"""Unit tests for tools/build_data.py parsing. Run: python3 -m unittest discover -s tests -p 'test_*.py'"""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "tools"))
import build_data as b  # noqa: E402


class NumTests(unittest.TestCase):
    def test_kinds(self):
        self.assertEqual(b.num(""), {"k": "blank", "v": [], "a": False})
        self.assertEqual(b.num("ー")["k"], "dash")
        self.assertEqual(b.num("―")["k"], "dash")
        self.assertEqual(b.num("-")["k"], "dash")
        self.assertEqual(b.num("D")["k"], "kd")
        self.assertEqual(b.num("0"), {"k": "num", "v": [0], "a": False})
        self.assertEqual(b.num("-12"), {"k": "num", "v": [-12], "a": False})
        self.assertEqual(b.num("※-3"), {"k": "num", "v": [-3], "a": True})
        self.assertEqual(b.num("122※"), {"k": "num", "v": [122], "a": True})
        self.assertEqual(b.num("-6～5"), {"k": "range", "v": [-6, 5], "a": False})
        self.assertEqual(b.num("-28～-23"), {"k": "range", "v": [-28, -23], "a": False})
        self.assertEqual(b.num("-60※-93"), {"k": "multi", "v": [-60, -93], "a": True})
        self.assertEqual(b.num("6+0")["k"], "text")
        self.assertEqual(b.num("※")["k"], "text")

    def test_zero_is_not_blank(self):
        self.assertNotEqual(b.num("0")["k"], b.num("")["k"])


class RecoveryTests(unittest.TestCase):
    def test_forms(self):
        r = b.recovery("全体 45")
        self.assertEqual(r["total"], {"k": "num", "v": [45], "a": False})
        self.assertEqual(r["rec"]["k"], "none")
        r = b.recovery("全体 ※36")
        self.assertTrue(r["total"]["a"])
        r = b.recovery("着地後3")
        self.assertEqual(r["land"]["v"], [3])
        r = b.recovery("21+着地後12")
        self.assertEqual((r["rec"]["v"], r["land"]["v"]), ([21], [12]))
        r = b.recovery("※23")
        self.assertEqual(r["rec"], {"k": "num", "v": [23], "a": True})
        r = b.recovery("着地9")
        self.assertEqual(r["rec"]["k"], "text", "not interpreted")
        self.assertEqual(b.recovery("")["rec"]["k"], "blank")


class OtherTests(unittest.TestCase):
    def test_scaling(self):
        s = b.scaling(["始動補正20%", "コンボ補正10％"])
        self.assertEqual(s["starter"]["v"], [20])
        self.assertEqual(s["combo"]["v"], [10])
        s = b.scaling(["初段コンボ補正10%\n2段目コンボ補正5%"])
        self.assertEqual(s["combo"]["v"], [10, 5])
        s = b.scaling(["※即時補正10%"])
        self.assertTrue(s["instant"]["a"])

    def test_cancel(self):
        self.assertEqual(b.cancel_tokens("SA3"), {"t": ["SA3"], "a": False})
        self.assertEqual(b.cancel_tokens("C※"), {"t": ["C"], "a": True})
        self.assertEqual(b.cancel_tokens("SA3,※"), {"t": ["SA3"], "a": True})
        self.assertEqual(b.cancel_tokens(""), {"t": [], "a": False})

    def test_attributes(self):
        self.assertEqual(b.attributes("上・弾")["t"], ["上", "弾"])
        self.assertEqual(b.attributes("中上")["seq"], ["中", "上"])
        self.assertEqual(b.attributes("上・弾/上・空弾")["t"], ["上", "弾", "空弾"])
        self.assertTrue(b.attributes("※中上")["a"])

    def test_invincibility(self):
        inv = b.invincibility(["1-20F 完全無敵"])
        self.assertEqual(inv[0]["iv"], [[1, 20]])
        self.assertEqual(inv[0]["types"], ["完全"])
        inv = b.invincibility(["1-9F,28-38F\u3000空中判定の打撃・空弾属性に対して無敵"])
        self.assertEqual(inv[0]["iv"], [[1, 9], [28, 38]])
        inv = b.invincibility(["硬直終了から5Fの間完全無敵 （パリィを継続した場合は無敵にならない）"])
        self.assertEqual(inv, [], "relative to the end of recovery: not a frame interval")
        inv = b.invincibility(["ヒット時のみ20-40F 完全無敵"])
        self.assertEqual(inv[0]["cond"], "ヒット時のみ")
        inv = b.invincibility(["発生5F\u30001-13F完全無敵"])
        self.assertEqual(inv[0]["iv"], [[1, 13]], "startup prefix is not an interval")
        inv = b.invincibility(["1-12F\u3000打撃・投げに対して無敵"])
        self.assertEqual(sorted(inv[0]["types"]), ["打撃", "投げ"])
        self.assertEqual(b.invincibility(["ボタンホールド時、5F～アーマー判定（1回）"]), [], "open end not extracted")

    def test_command_tokens(self):
        cmd = {"tokens": [{"type": "icon", "src": "/x/key-d.png"}, {"type": "icon", "src": "/x/key-dr.png"},
                          {"type": "icon", "src": "/x/key-r.png"}, {"type": "text", "text": " "},
                          {"type": "icon", "src": "/x/key-plus.png"}, {"type": "icon", "src": "/x/icon_punch_l.png"},
                          {"type": "text", "text": "弱"}]}
        self.assertEqual(b.command_tokens(cmd), [["d", "↓"], ["d", "↘"], ["d", "→"], ["d", "+"], ["b", "弱P"]])
        self.assertEqual(b.command_tokens({"tokens": [{"type": "text", "text": "（ジャンプ中に）"}]}), [["t", "（ジャンプ中に）"]])


if __name__ == "__main__":
    unittest.main()
