"""Regression tests for fixed-size subset probability scoring and RNG isolation."""

from itertools import combinations
from math import comb, log
from pathlib import Path
import sys
import unittest

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

from lottery.backtest import (  # noqa: E402
    _fixed_size_subset_stats,
    _prepare_subset_weights,
    _strategy_rng,
)


class FixedSizeSubsetProbabilityTests(unittest.TestCase):
    def test_uniform_weights_recover_uniform_subset_baseline(self):
        n, k = 35, 5
        inclusion, nll = _fixed_size_subset_stats(
            np.ones(n), k, np.array([0, 2, 8, 17, 34])
        )
        np.testing.assert_allclose(inclusion, k / n, rtol=0, atol=1e-12)
        self.assertAlmostEqual(nll, log(comb(n, k)), places=12)

    def test_dynamic_program_matches_exhaustive_subset_enumeration(self):
        weights = np.array([1.0, 2.0, 3.0, 4.0])
        k = 2
        subsets = list(combinations(range(len(weights)), k))
        masses = np.array(
            [np.prod(weights[list(subset)]) for subset in subsets], dtype=float
        )
        normalizer = masses.sum()
        expected_inclusion = np.zeros(len(weights))
        for subset, mass in zip(subsets, masses):
            expected_inclusion[list(subset)] += mass / normalizer

        selected = np.array([0, 3])
        expected_nll = log(normalizer) - log(weights[selected].prod())
        inclusion, nll = _fixed_size_subset_stats(weights, k, selected)

        np.testing.assert_allclose(
            inclusion, expected_inclusion, rtol=1e-12, atol=1e-12
        )
        self.assertAlmostEqual(nll, expected_nll, places=12)
        self.assertAlmostEqual(float(inclusion.sum()), k, places=12)

    def test_common_weight_scaling_does_not_change_subset_law(self):
        weights = np.array([0.25, 1.5, 2.0, 7.0, 3.5])
        selected = np.array([0, 2, 4])
        q1, nll1 = _fixed_size_subset_stats(weights, 3, selected)
        q2, nll2 = _fixed_size_subset_stats(weights * 19.0, 3, selected)
        np.testing.assert_allclose(q1, q2, rtol=1e-12, atol=1e-12)
        self.assertAlmostEqual(nll1, nll2, places=12)

    def test_invalid_weights_and_subsets_are_rejected(self):
        for weights in (
            np.array([-1.0, 1.0, 2.0]),
            np.array([np.nan, 1.0, 2.0]),
            np.zeros(3),
        ):
            with self.subTest(weights=weights):
                with self.assertRaises(ValueError):
                    _prepare_subset_weights(weights, 2)

        with self.assertRaises(ValueError):
            _fixed_size_subset_stats(np.ones(4), 2, np.array([0, 0]))
        with self.assertRaises(ValueError):
            _fixed_size_subset_stats(np.ones(4), 2, np.array([0, 1, 2]))


class StrategyRandomStreamTests(unittest.TestCase):
    def test_strategy_streams_are_independent_of_iteration_order(self):
        seed = 20261104
        original = {
            name: _strategy_rng(seed, name, "front").random(20)
            for name in ("random", "hot_30", "bayes")
        }
        reordered_names = ("bayes", "random", "hot_30")
        reordered = {
            name: _strategy_rng(seed, name, "front").random(20)
            for name in reordered_names
        }
        for name in original:
            np.testing.assert_array_equal(original[name], reordered[name])

    def test_front_and_back_streams_are_separate(self):
        seed = 12345
        front = _strategy_rng(seed, "hot_30", "front").random(20)
        back = _strategy_rng(seed, "hot_30", "back").random(20)
        self.assertFalse(np.array_equal(front, back))


if __name__ == "__main__":
    unittest.main()
