"""严格回测：只用历史信息选号，逐期结算真实奖级与奖金。

评价分两层：
* 结果层：命中个数、奖级分布、投入产出比（与理论超几何/期望值对比）；
* 概率层：对数损失、Brier 分数、校准曲线——比"中没中"灵敏得多，
  因为对数损失会惩罚过度自信的错误概率。

公开面：:class:`BacktestResult`（一次回测的全部产出）、:func:`run_backtest`（主入口）、
:func:`rolling_hit_rate`（滚动命中与累计收益）。

口径与单位：
    * ``mean_front_hits``：平均前区命中个数（个/注），理论值为 k²/N；
    * ``t_stat``：``(实测均值 − 理论值) / 标准误``，零假设是“与随机无差异”；
    * ``any_prize_rate``：至少中一个奖级的比例（0–1），与理论中奖率对照；
    * ``roi``：``奖金/投入 − 1``，受是否命中一二等奖的极端影响，只看它会误判策略；
    * ``mean_logloss``：固定选取 k 个号码的子集负对数似然（nats/期），均匀基准为 ln C(N,k)；
    * ``lift``：``均匀基准 − 模型对数损失``，大于 0 才说明该权重子集分布优于均匀分布；
    * ``brier``：子集模型推导出的边际入选概率与 0/1 结果的均方误差。

“概率层”比“结果层”灵敏：一次回测里一二等奖几乎必然缺席，收益率由一两注中小奖主导，
方差远大于信号；而对数损失每一期都在提供信息。

边界：回测只能说明“这些策略在历史上没有跑赢随机”，不能反推未来。任何策略的正收益率
都来自奖金结构的厚尾与抽样噪声，不构成中奖保证，也不构成购彩建议。
"""

from __future__ import annotations

import hashlib
from dataclasses import dataclass
from math import comb

import numpy as np
import pandas as pd

from .combinatorics import hypergeom_pmf, tier_probabilities
from .config import PRIZE_TIER, Game
from .data import LotteryData, prize_amounts
from .models import Context, Strategy, build_context


def _prepare_subset_weights(weights: np.ndarray, expected_size: int) -> np.ndarray:
    """Validate relative number weights for a fixed-size product-weight subset model.

    Scaling all weights by the same constant does not change a fixed-size subset
    distribution. Zero weights receive a tiny floor so an observed subset never
    gets an undefined log score; negative, non-finite, or all-zero inputs fail.
    """
    values = np.asarray(weights, dtype=float)
    if values.ndim != 1 or len(values) < expected_size or expected_size < 0:
        raise ValueError("weights must be a 1-D vector with at least k entries")
    if not np.all(np.isfinite(values)) or np.any(values < 0):
        raise ValueError("weights must be finite and non-negative")
    maximum = float(values.max(initial=0.0))
    if maximum <= 0:
        raise ValueError("at least one weight must be positive")
    scaled = values / maximum
    return np.maximum(scaled, 1e-12)


def _fixed_size_subset_stats(
    weights: np.ndarray,
    k: int,
    selected_indices: np.ndarray,
) -> tuple[np.ndarray, float]:
    """Return inclusion marginals and exact NLL for a k-subset product-weight model.

    The subset law is P(S) = product(weights[i] for i in S) / e_k(weights),
    where e_k is the k-th elementary symmetric polynomial. This is an explicit
    fixed-size probability model; it is not the distribution induced by the
    strategies' deterministic top-k picker and tiny tie-breaking jitter.
    """
    w = _prepare_subset_weights(weights, k)
    n = len(w)
    if not 0 <= k <= n:
        raise ValueError("k must be between zero and the number of weights")

    selected = np.asarray(selected_indices, dtype=int)
    if selected.ndim != 1 or len(selected) != k:
        raise ValueError("selected_indices must contain exactly k indices")
    if len(np.unique(selected)) != k or np.any(selected < 0) or np.any(selected >= n):
        raise ValueError("selected_indices must be unique valid zero-based indices")

    if k == 0:
        return np.zeros(n, dtype=float), 0.0

    log_w = np.log(w)

    # Prefix/suffix dynamic programs store log elementary symmetric polynomials.
    # logaddexp avoids overflow/underflow for sharply varying number weights.
    prefix = np.full((n + 1, k + 1), -np.inf, dtype=float)
    suffix = np.full((n + 1, k + 1), -np.inf, dtype=float)
    prefix[:, 0] = 0.0
    suffix[:, 0] = 0.0

    for i in range(n):
        for j in range(1, k + 1):
            prefix[i + 1, j] = np.logaddexp(
                prefix[i, j], log_w[i] + prefix[i, j - 1]
            )

    for i in range(n - 1, -1, -1):
        for j in range(1, k + 1):
            suffix[i, j] = np.logaddexp(
                suffix[i + 1, j], log_w[i] + suffix[i + 1, j - 1]
            )

    log_normalizer = float(prefix[n, k])
    inclusion = np.zeros(n, dtype=float)
    for i in range(n):
        log_other_subsets = -np.inf
        for left_count in range(k):
            right_count = k - 1 - left_count
            log_other_subsets = np.logaddexp(
                log_other_subsets,
                prefix[i, left_count] + suffix[i + 1, right_count],
            )
        inclusion[i] = np.exp(log_w[i] + log_other_subsets - log_normalizer)

    # Numerical roundoff can produce values infinitesimally outside [0, 1].
    inclusion = np.clip(inclusion, 0.0, 1.0)
    nll = log_normalizer - float(log_w[selected].sum())
    return inclusion, float(nll)


def _strategy_rng(seed: int, strategy_name: str, area: str) -> np.random.Generator:
    """Create a reproducible RNG stream independent of strategy list order."""
    if not isinstance(strategy_name, str) or not strategy_name:
        raise ValueError("every strategy must have a non-empty string name")
    key = hashlib.blake2b(
        f"{strategy_name}\0{area}".encode("utf-8"),
        digest_size=8,
        person=b"lottery-backtest",
    ).digest()
    stable_key = int.from_bytes(key, "little")
    sequence = np.random.SeedSequence(
        [int(seed), stable_key & 0xFFFFFFFF, stable_key >> 32]
    )
    return np.random.default_rng(sequence)


@dataclass
class BacktestResult:
    """一次回测的全部产出（逐期明细 + 各策略汇总 + 概率层指标）。

    Attributes:
        game: 彩种 key。
        start / end: 回测区间，左闭右开，实际回测 ``end - start`` 期。
        ledger: 逐期逐策略明细，列为 ``t`` / ``issue`` / ``date`` / ``strategy`` /
            ``front_hits`` / ``back_hits`` / ``tier`` / ``payout``（元）/ ``cost``（元）/
            ``front`` / ``back``（两位补零的号码文本）。
        summary: 按策略汇总，含平均命中、标准误、t 统计量、中奖率与投入产出。
        hit_distribution: 命中数分布长表，含 ``observed`` 与超几何 ``theory``。
        calibration: 概率分箱后的校准点，``predicted`` / ``observed`` / ``count``。
        logloss: 概率层指标，含逐期对数损失数组 ``per_draw``。
    """

    game: str
    start: int
    end: int
    ledger: pd.DataFrame
    summary: pd.DataFrame
    hit_distribution: pd.DataFrame
    calibration: pd.DataFrame
    logloss: pd.DataFrame


def run_backtest(
    data: LotteryData,
    features: pd.DataFrame,
    strategies: list[Strategy],
    start: int,
    end: int | None = None,
    seed: int = 20261104,
) -> BacktestResult:
    """逐期回测一组策略，并同时给出结果层与概率层评价。

    Args:
        data: 完整开奖数据。
        features: 逐期特征表（透传给 :func:`lottery.models.build_context`）。
        strategies: 待比较的策略实例；同一实例会在整个区间上复用。
        start: 起始期下标（0 起、含），调用方通常取最后 1500 期。
        end: 结束期下标（不含），默认到数据末尾；超过 ``data.n`` 会被截断。
        seed: 随机种子；每个策略、前后区分别派生稳定独立的随机流。

    Returns:
        :class:`BacktestResult`；``ledger`` 的行数等于 ``(end - start) × len(strategies)``。

    Raises:
        KeyError: ``prize_amounts`` 缺少某期奖级金额（``data/*.csv`` 与 ``*_prizes.csv``
            不一致时会触发）；或 ``start >= end`` 使汇总表为空、随后按列名排序失败。

    概率层将 ``probabilities()`` 返回的单号码相对权重解释为固定 k 子集的乘积权重分布；
    这不是 top-k 选号器及其并列抖动所诱导的真实抽样分布，报告只将它作为明确标注的
    概率评分模型。每个策略的前区、后区使用独立随机流，策略列表顺序不影响结果。
    """
    names = [strategy.name for strategy in strategies]
    if any(not isinstance(name, str) or not name for name in names):
        raise ValueError("every strategy must have a non-empty string name")
    if len(set(names)) != len(names):
        raise ValueError("strategy names must be unique within one backtest")

    game: Game = data.game
    end = data.n if end is None else min(end, data.n)
    ctx = build_context(data, features)
    amounts = prize_amounts(game.key)
    issues = data.df["issue"].to_numpy()
    tier_fn = PRIZE_TIER[game.key]
    rngs = {
        strategy.name: {
            "front": _strategy_rng(seed, strategy.name, "front"),
            "back": _strategy_rng(seed, strategy.name, "back"),
        }
        for strategy in strategies
    }

    # 预先转成 set：结算要做 (end-start)×策略数 次交集，避免每次都做线性查找。
    actual_front = [set(np.flatnonzero(row) + 1) for row in data.front]
    actual_back = [set(np.flatnonzero(row) + 1) for row in data.back]

    ledger: list[dict] = []
    for t in range(start, end):
        for strategy in strategies:
            front = strategy.pick_front(ctx, t, rngs[strategy.name]["front"])
            back = strategy.pick_back(ctx, t, rngs[strategy.name]["back"])
            front_hits = len(actual_front[t] & set(front.tolist()))
            back_hits = len(actual_back[t] & set(back.tolist()))
            tier = tier_fn(front_hits, back_hits)
            issue = issues[t]
            payout = float(amounts.loc[issue, tier]) if tier else 0.0
            ledger.append(
                {
                    "t": t,
                    "issue": issue,
                    "date": data.df["date"].iloc[t],
                    "strategy": strategy.name,
                    "front_hits": front_hits,
                    "back_hits": back_hits,
                    "tier": tier,
                    "payout": payout,
                    "cost": game.price,
                    "front": " ".join(f"{n:02d}" for n in front),
                    "back": " ".join(f"{n:02d}" for n in back),
                }
            )

    ledger_df = pd.DataFrame(ledger)

    # ---- 汇总 ----------------------------------------------------------
    # 及格线：随机一注的期望命中个数 k²/N；策略均值必须显著超过它才有研究价值。
    theoretical_hits = game.front_mean_hits
    rows = []
    for name, group in ledger_df.groupby("strategy", sort=False):
        hits = group["front_hits"].to_numpy(dtype=float)
        n = len(hits)
        mean = hits.mean()
        # 样本标准误；只有 1 期时无法估计离散度，置 NaN 而不是抛错。
        se = hits.std(ddof=1) / np.sqrt(n) if n > 1 else np.nan
        cost = group["cost"].sum()
        payout = group["payout"].sum()
        rows.append(
            {
                "strategy": name,
                "draws": n,
                "mean_front_hits": mean,
                "theoretical_hits": theoretical_hits,
                "diff": mean - theoretical_hits,
                "se": se,
                "t_stat": (mean - theoretical_hits) / se if se else np.nan,
                "any_prize_rate": float((group["tier"] > 0).mean()),
                "theoretical_any_prize": float(tier_probabilities(game)[1:].sum()),
                "jackpots": int((group["tier"] == 1).sum()),
                "cost": cost,
                "payout": payout,
                "roi": payout / cost - 1 if cost else np.nan,
            }
        )
    # 按平均命中降序：报告与图表都取 iloc[0] 当作“最佳策略”，因此这里的排序
    # 就是“最佳”的定义（而不是收益率）。
    summary = pd.DataFrame(rows).sort_values("mean_front_hits", ascending=False)

    # ---- 命中数分布 vs 超几何 -------------------------------------------
    k = game.front_pick
    theory = hypergeom_pmf(game.front_pool, k, k)
    dist_rows = []
    for name, group in ledger_df.groupby("strategy", sort=False):
        counts = np.bincount(group["front_hits"], minlength=k + 1) / len(group)
        dist_rows.append({"strategy": name, "hits": np.arange(k + 1), "observed": counts, "theory": theory[: k + 1]})
    hit_distribution = pd.concat(
        [pd.DataFrame({"strategy": r["strategy"], "hits": r["hits"], "observed": r["observed"], "theory": r["theory"]}) for r in dist_rows],
        ignore_index=True,
    )

    # ---- 概率层评价：前区与后区分别评分 -------------------------------
    logloss_rows = []
    calib_points = []
    for area in ("front", "back"):
        pool = game.front_pool if area == "front" else game.back_pool
        pick = game.front_pick if area == "front" else game.back_pick
        uniform_ll = float(np.log(comb(pool, pick)))
        uniform_brier = float((pick / pool) * (1.0 - pick / pool))
        for strategy in strategies:
            first_weights = strategy.probabilities(ctx, start, area)
            if first_weights is None:
                continue
            ll_values = []
            preds, outcomes = [], []
            matrix = data.front if area == "front" else data.back
            for t in range(start, end):
                raw_weights = strategy.probabilities(ctx, t, area)
                weights = _prepare_subset_weights(raw_weights, pick)
                y = matrix[t].astype(bool)
                selected = np.flatnonzero(y)
                inclusion, nll = _fixed_size_subset_stats(weights, pick, selected)
                ll_values.append(nll)
                preds.append(inclusion)
                outcomes.append(y)
            ll = np.asarray(ll_values, dtype=float)
            preds_arr = np.concatenate(preds)
            outcomes_arr = np.concatenate(outcomes).astype(float)
            brier = float(np.mean((outcomes_arr - preds_arr) ** 2))
            logloss_rows.append(
                {
                    "strategy": strategy.name,
                    "area": area,
                    "mean_logloss": float(ll.mean()),
                    "uniform_logloss": uniform_ll,
                    "lift": uniform_ll - float(ll.mean()),
                    "brier": brier,
                    "uniform_brier": uniform_brier,
                    "per_draw": ll,
                    "score_type": "fixed_size_product_weight_subset",
                }
            )
            # 校准使用由固定大小子集分布精确推导出的边际入选概率。
            bins = np.unique(np.quantile(preds_arr, np.linspace(0, 1, 11)))
            if len(bins) >= 2:
                idx = np.clip(np.digitize(preds_arr, bins[1:-1]), 0, len(bins) - 2)
                for bin_index in range(len(bins) - 1):
                    mask = idx == bin_index
                    if mask.sum() < 30:
                        continue
                    calib_points.append(
                        {
                            "strategy": strategy.name,
                            "area": area,
                            "bin": bin_index,
                            "predicted": float(preds_arr[mask].mean()),
                            "observed": float(outcomes_arr[mask].mean()),
                            "count": int(mask.sum()),
                        }
                    )
    logloss = pd.DataFrame(logloss_rows)
    calibration = pd.DataFrame(calib_points)

    return BacktestResult(
        game=game.key,
        start=start,
        end=end,
        ledger=ledger_df,
        summary=summary,
        hit_distribution=hit_distribution,
        calibration=calibration,
        logloss=logloss,
    )


def rolling_hit_rate(ledger: pd.DataFrame, window: int = 100) -> pd.DataFrame:
    """各策略的滚动平均命中数与累计收益，用于展示"优势是否稳定"。

    Args:
        ledger: :attr:`BacktestResult.ledger`。
        window: 滚动窗口期数；前 ``window//2`` 期没有完整窗口，用 ``min_periods`` 放宽，
            避免曲线左端出现一长段空白。

    Returns:
        长表，列为 ``t`` / ``strategy`` / ``rolling_hits``（个/注）/ ``cum_payout``（元）/
        ``cum_cost``（元）；每个策略一段，段内按 ``t`` 升序。
    """
    frames = []
    for name, group in ledger.groupby("strategy", sort=False):
        group = group.sort_values("t")
        frames.append(
            pd.DataFrame(
                {
                    "t": group["t"].to_numpy(),
                    "strategy": name,
                    "rolling_hits": group["front_hits"].rolling(window, min_periods=window // 2).mean().to_numpy(),
                    "cum_payout": group["payout"].cumsum().to_numpy(),
                    "cum_cost": group["cost"].cumsum().to_numpy(),
                }
            )
        )
    return pd.concat(frames, ignore_index=True)
