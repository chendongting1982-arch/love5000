"""官方开奖接口抓取的代理回退测试。

覆盖分支：
  * 系统代理抛 `ProxyError` 时自动改用 `trust_env=False` 的直连会话；
  * 一旦切换直连，后续请求不再尝试系统代理；
  * 设置 `LOTTERY_PROXY` 时使用显式代理；
  * 直连仍失败时，`RuntimeError` 带上异常类型便于页面排错。

隔离：全部使用 mock，不联网、不读写真实数据。
"""
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

import requests

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import _common  # noqa: E402


class FakeResponse:
    def raise_for_status(self):
        pass


class LotteryCommonProxyTest(unittest.TestCase):
    def setUp(self):
        _common._DIRECT_ONLY = False
        _common._EXPLICIT_PROXY = ""

    def tearDown(self):
        _common._DIRECT_ONLY = False
        _common._EXPLICIT_PROXY = ""

    def test_falls_back_to_direct_when_system_proxy_fails(self):
        with patch.object(
            _common.requests,
            "get",
            side_effect=requests.exceptions.ProxyError("proxy down"),
        ), patch.object(
            _common._DIRECT_SESSION, "get", return_value=FakeResponse()
        ) as direct:
            result = _common.get("https://example.test/api", retries=1)

        self.assertIsInstance(result, FakeResponse)
        self.assertTrue(_common._DIRECT_ONLY)
        direct.assert_called_once()

    def test_direct_mode_skips_system_proxy_after_fallback(self):
        _common._DIRECT_ONLY = True
        with patch.object(_common.requests, "get") as system, patch.object(
            _common._DIRECT_SESSION, "get", return_value=FakeResponse()
        ) as direct:
            _common.get("https://example.test/api", retries=1)

        system.assert_not_called()
        direct.assert_called_once()

    def test_explicit_proxy_is_passed_to_direct_session(self):
        _common._EXPLICIT_PROXY = "http://127.0.0.1:7890"
        with patch.object(
            _common._DIRECT_SESSION, "get", return_value=FakeResponse()
        ) as direct:
            _common.get("https://example.test/api", retries=1)

        _, kwargs = direct.call_args
        self.assertEqual(
            kwargs["proxies"],
            {"http": "http://127.0.0.1:7890", "https": "http://127.0.0.1:7890"},
        )

    def test_error_message_includes_exception_type(self):
        _common._DIRECT_ONLY = True
        with patch.object(
            _common._DIRECT_SESSION,
            "get",
            side_effect=requests.exceptions.ConnectionError("down"),
        ):
            with self.assertRaises(RuntimeError) as context:
                _common.get("https://example.test/api", retries=1)

        self.assertIn("https://example.test/api", str(context.exception))
        self.assertIn("ConnectionError", str(context.exception))


if __name__ == "__main__":
    unittest.main()
