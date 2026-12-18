"""私密访谈：Qwen 只选择意象，所有问句由固定模板和用户原话组成。"""

import atexit
import http.client
import json
import os
from pathlib import Path
import re
import secrets
import socket
import subprocess
import threading
import time


# 意象词 → 插画、取证词、细节追问、给十年后的问题。证据词只用来定位原句。
_THEMES = [
    ("江边 大海 湖水 散步 雨天", "river", "江 河 海 岸 水 浪 湖 雨 散步",
     "那一刻，闭上眼睛还能听见什么？", "十年后再读到这里，你想请自己去哪儿走一走？"),
    ("旅行 故乡 远方 告别 毕业 重逢", "river", "旅行 故乡 家乡 离开 毕业 见面 告别 远方 路上",
     "如果只留下一张照片，你会把镜头对准哪里？", "你想问十年后的自己，有没有重回哪个地方？"),
    ("亲情 家人 朋友 陪伴 思念", "river", "家 外婆 爷 奶 姥 爸 妈 父 母 姐 哥 弟 妹 友 想念 陪伴",
     "有哪一句话或哪个小动作，是你想记住的？", "十年后，你最想提醒自己把时间留给谁？"),
    ("星空 银河 夜晚 月亮 灯光 傍晚", "night", "星 灯 月光 夜 天黑 银河 月亮 傍晚",
     "当时的光是什么颜色？还记得它落在哪里吗？", "十年后读到这里，你希望自己还能为怎样的瞬间停下来？"),
    ("遗憾 孤独 心情 失落", "night", "难过 失落 孤独 害怕 心情 遗憾 哭 眼泪 紧张",
     "如果愿意说，当时有哪个小细节让你印象最深？", "你想给十年后的自己留一句怎样的安慰或提醒？"),
    ("梦想 游戏 写作 创作 勇气 希望", "night", "梦 游戏 写 画 做出 勇气 希望 创作 第一次 代码",
     "哪一个具体的瞬间，让你决定把它写进信里？", "十年后，你最想问自己还在坚持什么？"),
    ("麦田 春天 阳光 花朵 草地 骑车 跑步 运动", "field", "麦 田 春 阳光 花 草 骑 车 跑 风 运动",
     "还记得那时的风、温度，或身体的一点感觉吗？", "如果十年后可以重温这一刻，你想请自己做什么？"),
    ("美食 味道 童年 动物 小狗 小猫", "field", "饭 菜 面 食 味 香 甜 童年 小时 狗 猫",
     "这段记忆里，有没有一种特别的气味或触感？", "你想请十年后的自己，替今天的你记住什么？"),
    ("音乐 声音 学校 成长 努力 成就 快乐", "field", "歌 音 声响 学校 校园 成长 努力 成功 快乐 笑",
     "如果能回放其中三秒，你想留住哪三秒？", "你想问十年后的自己，现在最享受哪件小事？"),
]
_LABELS = {word: row for row in _THEMES for word in row[0].split()}
_GRAMMAR = "root ::= " + " | ".join(f'"{word}"' for word in _LABELS) + "\n"
_FIXED = ("那一刻，有哪个小细节是你不想忘记的？", "你想对十年后的自己说一句什么话？")
_HOST = "127.0.0.1"


def _parent_job(process):
    """Windows 作业最后一个句柄关闭时，连同推理进程一起退出（含强制关窗）。"""
    if os.name != "nt":
        return None
    import ctypes as ct
    from ctypes.wintypes import DWORD, HANDLE

    class Limits(ct.Structure):  # JOBOBJECT_EXTENDED_LIMIT_INFORMATION
        _fields_ = [
            ("time_limits", ct.c_int64 * 2), ("flags", DWORD),
            ("working_set", ct.c_size_t * 2), ("active_processes", DWORD),
            ("affinity", ct.c_size_t), ("priority", DWORD), ("scheduling", DWORD),
            ("io_counters", ct.c_uint64 * 6), ("memory_limits", ct.c_size_t * 4)
        ]

    kernel = ct.WinDLL("kernel32")
    kernel.CreateJobObjectW.restype = HANDLE
    job = HANDLE(kernel.CreateJobObjectW(None, None))
    if not job:
        return None
    limits = Limits()
    limits.flags = 0x2000  # JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
    if (kernel.SetInformationJobObject(job, 9, ct.byref(limits), ct.sizeof(limits))
            and kernel.AssignProcessToJobObject(job, HANDLE(process._handle))):
        return lambda: kernel.CloseHandle(job)
    kernel.CloseHandle(job)
    return None  # 某些宿主禁止嵌套作业，此时仍有 finally + atexit。


def _select(answers, label):
    if not label:
        return "river", 0, _FIXED[len(answers)-1] if len(answers) < 3 else ""
    _, art, cues, detail, future = _LABELS[label]

    def score(i):
        text = answers[i]
        hits = sum(cue in text for cue in cues.split())
        return (label in text, hits, min(len(text), 120))

    focus = max(range(len(answers)), key=score)
    return art, focus, (detail, future, "")[len(answers)-1]


class Interview:
    def __init__(self, enabled=True):
        self._process = None
        self._release_job = None
        self._lock = threading.Lock()
        if not enabled:
            return
        root = Path(__file__).resolve().parent
        model = root / "model"
        exe, weights = model / "runtime" / "llama-server.exe", model / "models" / "qwen.gguf"
        if not (exe.is_file() and weights.is_file()):
            return
        try:
            with socket.socket() as sock:
                sock.bind((_HOST, 0))
                self._port = sock.getsockname()[1]
            # 一次性进程密钥不进命令行，也不继承主进程的代理、模型参数或任何云凭证。
            self._token = secrets.token_hex(32)
            env = {k: os.environ[k] for k in ("SYSTEMROOT", "TEMP", "TMP", "PATH", "USERPROFILE")
                   if k in os.environ}
            env["LLAMA_API_KEY"] = self._token
            self._process = subprocess.Popen(
                [str(exe), "-m", str(weights), "--offline", "--host", _HOST,
                 "--port", str(self._port), "--no-webui", "--log-disable", "--no-slots",
                 "--no-cache-prompt", "--cache-ram", "0", "--threads-http", "2",
                 "-np", "1", "-t", str(min(os.cpu_count() or 2, 4)), "-c", "2048", "--no-warmup"],
                env=env, cwd=exe.parent, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
            atexit.register(self.close)
            self._release_job = _parent_job(self._process)
            start = time.monotonic()
            while self.ready and time.monotonic() - start < 20:
                try:
                    if self._request("/health", timeout=.45).get("status") == "ok":
                        return
                except (OSError, http.client.HTTPException, ValueError):
                    pass
                time.sleep(.08)
        except OSError:
            pass
        self.close()

    @property
    def ready(self):
        return self._process is not None and self._process.poll() is None

    def close(self):
        with self._lock:
            if self.ready:
                self._process.terminate()
                try:
                    self._process.wait(timeout=3)
                except subprocess.TimeoutExpired:
                    self._process.kill()
                    self._process.wait()
            self._process = None
            if self._release_job:
                self._release_job()
                self._release_job = None
            atexit.unregister(self.close)

    def _request(self, path, data=None, timeout=12):
        # 直连固定回环地址，不经系统代理，不跟随重定向。
        conn = http.client.HTTPConnection(_HOST, self._port, timeout=timeout)
        try:
            body = json.dumps(data).encode() if data else None
            conn.request("POST" if data else "GET", path, body,
                         {"Authorization": "Bearer " + self._token, "Content-Type": "application/json"})
            response = conn.getresponse()
            if response.status != 200:
                raise OSError("本地模型暂未就绪")
            obj = json.loads(response.read(65536))
            if not isinstance(obj, dict):
                raise ValueError("响应格式异常")
            return obj
        finally:
            conn.close()

    def _infer(self, answers):
        # 只截取首尾作为分类样本，不改变界面保留的完整原信。
        parts = [s if len(s) <= 144 else s[:96] + "…" + s[-48:] for s in answers]
        text = "\n".join(parts).replace("<|", "＜|")
        prompt = ("<|im_start|>system\n你擅长对中文短文作语义分类。请只按要求输出标签。<|im_end|>\n"
                  f"<|im_start|>user\n{text}\n这段话写的是什么？只回答一个具体的关键词。\n"
                  "<|im_end|>\n<|im_start|>assistant\n")
        obj = self._request("/completion", {"prompt": prompt, "grammar": _GRAMMAR,
                            "n_predict": 10, "temperature": 0, "cache_prompt": False})
        label = obj.get("content")
        return label if isinstance(label, str) and label in _LABELS else None

    def reply(self, answers):
        """输入 1–3 条非空答复。仅本次实际采用本地模型结果时 ai 才为真。"""
        if not (isinstance(answers, list) and 1 <= len(answers) <= 3
                and all(isinstance(s, str) and s.strip() for s in answers)):
            raise ValueError("请提供一到三条非空答复")
        t0 = time.monotonic()
        label = None
        with self._lock:
            if self.ready:
                try:
                    label = self._infer(answers)
                except (OSError, http.client.HTTPException, ValueError):
                    pass
        art, focus, question = _select(answers, label)
        if question:
            text = re.sub(r"\s+", " ", answers[-1]).strip()
            quote = text[:20] + ("…" if len(text) > 20 else "")
            question = f"「{quote}」\n{question}"
        return {"ai": label is not None, "ms": round(1000 * (time.monotonic() - t0)),
                "question": question, "art": art, "focus": focus}
