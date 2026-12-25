"""把 inventory 的 Showcase 和系統畫面匯出成純靜態頁，放到 works/moho/。

用 inventory 自己的 Python 執行（原始資料庫只讀，不會改到）：
    ~/Desktop/inventory/moho-local/.venv/bin/python tools/export_moho.py
在資料庫副本上匯出：先清掉金鑰、把 LINE 真人換成示範名稱，並擋住所有對外連線與外部程式（LLM、LINE、寄信）。
"""
import asyncio, html, os, pathlib, re, shutil, socket, sqlite3, subprocess, sys, tempfile
from urllib.parse import parse_qsl, urlencode, urlsplit

APP = pathlib.Path.home() / "Desktop/inventory/moho-local"
OUT = pathlib.Path(__file__).resolve().parent.parent / "works/moho"
TMP = pathlib.Path(tempfile.mkdtemp())
DB = TMP / "moho.db"

src = sqlite3.connect(f"file:{APP}/var/showcase_base.db?mode=ro", uri=True)
con = sqlite3.connect(DB)
src.backup(con); src.close()

# ---------- 清掉金鑰與真人資料 ----------
for key in ("postback_secret", "gmail_user", "gmail_app_password", "public_base_url", "liff_id", "line_login_channel_id",
            "line_channel_secret", "line_access_token", "admin_password_hash", "admin_session_secret", "admin_username"):
    con.execute("DELETE FROM settings WHERE key=?", (key,))
con.execute("DELETE FROM settings_history")
# R01、R02 是教材裡的虛構客人；R05 之後是攤位上加 LINE 的真人
real = con.execute("SELECT id, name FROM customers WHERE id LIKE 'R%' AND id NOT IN ('R01','R02') ORDER BY id").fetchall()
people = {name: f"零售客人 {i}" for i, (_, name) in enumerate(real, 1)}
line_names = [r[0] for r in con.execute("SELECT display_name FROM line_users") if r[0]]
real_names = {n for n in [*people, *line_names, "蒲冠吉"] if n}
for (cid, name) in real:
    con.execute("UPDATE customers SET name=?, contact=?, address='' WHERE id=?", (people[name], people[name], cid))
for table in ("line_users", "messages", "llm_calls", "line_events", "outbox", "notifications", "audit", "bindings",
              "customer_delivery_addresses"):
    where = {"messages": " WHERE customer_id NOT LIKE 'K%'"}.get(table, "")
    con.execute(f"DELETE FROM {table}{where}")
for (table,) in con.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall():
    for col in con.execute(f"PRAGMA table_info({table})").fetchall():
        for old in sorted((n for n in real_names if len(n) > 1), key=len, reverse=True):
            con.execute(f'UPDATE "{table}" SET "{col[1]}"=replace("{col[1]}",?,?) WHERE typeof("{col[1]}")=\'text\' AND instr("{col[1]}",?)',
                        (old, people.get(old, "示範客人"), old))
for table, col in (("suppliers", "email"),):   # 測試寄信時填過真實信箱
    con.execute(f"UPDATE {table} SET {col}='order@example.com' WHERE {col} NOT LIKE '%example%'")
con.commit(); con.close()

# ---------- 載入系統，但不啟動排程，也不准連外 ----------
os.environ.update(VAR_DIR=str(TMP), DB_PATH=str(DB), LLM_PROVIDER="mock", DEMO="1", SHOWCASE_Q9_URL="")
os.chdir(APP); sys.path.insert(0, str(APP))
from app import db, showcase  # noqa: E402
from app.main import app      # noqa: E402

def blocked(*_a, **_k):
    raise OSError("匯出時不允許連外")
socket.socket.connect = socket.create_connection = blocked
subprocess.Popen = blocked

def get(url: str) -> str:
    u, sent = urlsplit(url), []
    scope = dict(type="http", asgi={"version": "3.0"}, http_version="1.1", method="GET", scheme="http", path=u.path,
                 raw_path=u.path.encode(), query_string=u.query.encode(), root_path="", client=("127.0.0.1", 1),
                 server=("127.0.0.1", 80), headers=[(b"host", b"127.0.0.1")])
    async def receive(): return {"type": "http.request", "body": b"", "more_body": False}
    async def send(m): sent.append(m)
    asyncio.run(app(scope, receive, send))
    assert sent[0]["status"] == 200, (url, sent[0]["status"])
    return b"".join(m.get("body", b"") for m in sent[1:]).decode()

# ---------- 要匯出哪些頁 ----------
TABS = ("sales", "profit", "products", "customers", "traffic", "supply")
SYSTEM = {"today", "morning", "dashboard", "drafts", "orders", "picking", "deliveries", "pickups", "replenish", "purchasing",
          "receiving", "arrivals", "suppliers", "inventory", "future", "freezer", "expiry", "consign", "items", "forecast", "rules"}

def target(url: str) -> str | None:
    """系統網址 → 匯出後的檔案（相對 works/moho/）；沒有匯出的頁回 None。"""
    u = urlsplit(html.unescape(url)); q = dict(parse_qsl(u.query)); path = u.path.strip("/")
    if path == "showcase": return "showcase/index.html"
    if path == "showcase/cases": return "showcase/cases.html"
    if path == "showcase/video": return "showcase/video.html"
    if m := re.fullmatch(r"showcase/t/(\w+)", path): return f"showcase/{m[1]}-{q.get('p', '1')}.html"
    if path not in SYSTEM: return None
    keep = {k: v for k, v in q.items() if k in ("tab", "p", "ch", "by", "show")}
    if path != "dashboard" and set(q) - {"show"}: return None
    return "system/" + "-".join([path, *(f"{k}_{v}" for k, v in sorted(keep.items()))]) + ".html"

def url_of(url: str) -> str:
    u = urlsplit(html.unescape(url)); return u.path + (f"?{u.query}" if u.query else "")

queue = ["/showcase", "/showcase/cases", "/showcase/video"]
queue += [f"/showcase/t/{t['id']}?p={i}" for t in showcase.TOPICS for i in range(1, len(showcase.slides_for(t)) + 1)]
queue += [f"/{p}" for p in sorted(SYSTEM)]
queue += [showcase.case_href(c) for c in showcase.CASES.values() if c.get("page") and "voiceqa" not in showcase.case_href(c)]   # 含聚光燈接著看的頁（連結在 JS 裡）
pages, base_of = {}, {}
while queue:
    url = queue.pop(0); dest = target(url)
    if dest in pages: continue
    assert len(pages) < 400, "頁數太多，檢查 target()"
    pages[dest] = get(url); base_of[dest] = url
    here = urlsplit(url).path
    for href in re.findall(r'href="([^"]+)"', pages[dest]):
        full = here + href if href.startswith("?") else href
        if full.startswith("/") and target(full) and target(full) not in pages: queue.append(url_of(full))

# ---------- 改成靜態頁 ----------
CSP = ("default-src 'self' data:; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
       "connect-src 'none'; form-action 'none'")
def rewrite(dest: str, s: str) -> str:
    here = urlsplit(base_of[dest]).path
    def link(m):
        attr, href = m[1], html.unescape(m[2])
        if href.startswith("/static/"): return f'{attr}="../assets/{href[8:].split("?")[0]}"'
        full = here + href if href.startswith("?") else href
        if not full.startswith("/"): return m[0]
        t = target(full)
        frag = "#" + urlsplit(full).fragment if urlsplit(full).fragment else ""
        return f'{attr}="../{t}{frag}"' if t in pages else ('data-static=""' if attr == "href" else f'{attr}=""')
    s = s.replace('src="/showcase/video/play"', 'src="../assets/promo.html"')
    s = re.sub(r'<div class="finder">.*?</div>\s*</div>', "", s, flags=re.S)
    s = re.sub(r'(href|src|data-prev|data-next|data-home)="([^"]*)"', link, s)
    s = re.sub(r'\sdata-(watch|autorefresh)="[^"]*"', "", s)
    s = re.sub(r'<script src="[^"]*tour\.js"></script>', "", s)
    # 側邊選單只留有匯出的頁；空的分組一起拿掉
    s = re.sub(r'<aside class="sidenav">.*?</aside>', lambda m: re.sub(r'<details class="navsec"[^>]*><summary>[^<]*</summary>\s*</details>', "",
               re.sub(r'<a data-static=""[^>]*>.*?</a>', "", m[0], flags=re.S)), s, flags=re.S)
    # Showcase：不放團隊和未設定的外部系統
    s = re.sub(r'<a data-static="" class="[^"]*">團隊</a>', "", s)
    s = re.sub(r'<a class="tp-own".*?</a>', "", s, flags=re.S)
    s = re.sub(r'<p class="tp-demo[^"]*"[^>]*><span class="tp-note">.*?</span>\s*</p>', "", s, flags=re.S)
    s = s.replace("系統即時計算", "系統計算")
    s = re.sub(r'<figure class="tp-qr">.*?</figure>', "", s, flags=re.S)
    s = re.sub(r'<div class="sc-attract".*?</div>', "", s, flags=re.S)
    s = s.replace(' target="_blank" rel="noopener">開啟系統', ">開啟系統")
    if dest.startswith("showcase/"):
        s = s.replace("<nav>", '<nav><a href="../">作品介紹</a>', 1)
    else:
        s = s.replace('<div class="shell">', '<div class="static-bar">展示用靜態畫面，資料為教學示範。<a href="../">回作品介紹</a><a href="../showcase/index.html">回 Showcase</a></div><div class="shell">', 1)
        s = s.replace("</body>", '<script src="../assets/static.js"></script></body>')
        s = re.sub(r"window\.SHOW_TOPIC=(\"[^\"]*\")", lambda m: f'window.SHOW_TOPIC="../{target(m[1][1:-1])}"', s)
        s = re.sub(r'("href": ")(/[^"]*)', lambda m: m[1] + f"../{target(m[2].encode().decode('unicode_escape'))}", s)
        s = s.replace("this.form.submit()", "staticNotice()")
        if "show_line" in dest:   # 不接儀表板：和「營運儀表板」的導覽重複
            s = re.sub(r"window\.SHOW_NEXT=\{[^}]*\}", "window.SHOW_NEXT=null", s)
    return s.replace('<meta charset="utf-8">', f'<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="{CSP}">', 1)

for sub in ("showcase", "system", "assets"): shutil.rmtree(OUT / sub, ignore_errors=True)
for dest, s in pages.items():
    f = OUT / dest; f.parent.mkdir(parents=True, exist_ok=True); f.write_text(rewrite(dest, s))

A = OUT / "assets"; (A / "brand").mkdir(parents=True)
for f in ("app.css", "app.js", "showcase.css", "showcase.js", "showcase_bi.js", "governance.css", "uiux.css", "uiux.js",
          "spotlight.css", "spotlight.js", "brand/favicon.png", "brand/avatar.png"):
    shutil.copy(APP / "app/static" / f, A / f)
for f in ("app.css", "showcase.css"):   # 字型檔 12MB，改用系統字型
    (A / f).write_text(re.sub(r"@font-face \{.*?\}\s*", "", (A / f).read_text(), count=1, flags=re.S))

shutil.copy(showcase.VIDEO_FILE, A / "promo.html")

def patch(name, *pairs):
    s = (A / name).read_text()
    for old, new in pairs:
        assert old in s, (name, old); s = s.replace(old, new)
    (A / name).write_text(s)
patch("spotlight.js", ('"/showcase"', '"../showcase/index.html"'),
      # 從作品介紹頁進來（?from=intro）的導覽，結束後回作品介紹，不落在 Showcase 中間
      ("  if (!steps.length) return;", '  if (!steps.length) return;\n  var intro = location.search === "?from=intro", home = intro ? "../" : "../showcase/index.html";\n  if (intro) back = "../";'),
      ("encodeURI(then.href) +", 'encodeURI(then.href) + (intro ? location.search : "") +'),
      ("""'">回到主題</a>')""", """'">' + (intro ? "回作品介紹" : "回到主題") + '</a>')"""),
      ("""href="../showcase/index.html" title="回到所有主題">✕ 所有主題</a>'""", """href="' + home + '">✕ ' + (intro ? "作品介紹" : "所有主題") + '</a>'"""),
      ('"Escape") location.href = "../showcase/index.html"', '"Escape") location.href = home'))
patch("showcase.js", (r'/^\/showcase\/t\/([^/]+)$/', r'/\/showcase\/([a-z]+)-(\d+)\.html$/'),
      ('parseInt(u.searchParams.get("p") || "1", 10)', "parseInt(m[2], 10)"),
      ('{ "/showcase/cases": "cases", "/showcase": "home", "/showcase/team": "team" }[u.pathname]',
       '{ "cases.html": "cases", "index.html": "home", "": "home" }[u.pathname.split("/showcase/")[1]]'),
      ('["/showcase/cases", "/showcase", "/showcase/team"]', "[]"), ('"/showcase"', '"index.html"'))
(A / "static.js").write_text('''/* 靜態展示：按鈕和沒有匯出的連結只提示，不送出任何資料 */
function staticNotice() { toast("展示用靜態畫面，這個操作不會執行"); }
document.addEventListener("submit", function (e) { e.preventDefault(); e.stopImmediatePropagation(); staticNotice(); }, true);
document.addEventListener("click", function (e) {
  var x = e.target.closest("[data-static], .rsup-make");
  if (x) { e.preventDefault(); e.stopImmediatePropagation(); staticNotice(); }
}, true);
''')
with (A / "app.css").open("a") as f:
    f.write("\n.static-bar { padding: 8px 16px; background: var(--amber-soft); font-size: 13px; }\n.static-bar a { margin-left: 8px; }\n[data-static] { cursor: default; }\n")

with (A / "showcase.css").open("a") as f:   # 短片外框照影片 16:9 加 64px 控制列，四周不留白
    f.write("\n.vd-frame { flex:none; align-self:center; aspect-ratio:auto; container-type:inline-size; width:min(100%, max(320px, calc((100dvh - 240px) * 16 / 9))); }\n.vd-frame iframe { height:calc(100cqw * 9 / 16 + 64px); }\n")

# ---------- 檢查：沒有真人、金鑰、連外、斷鏈 ----------
bad = []
team = [n for n in ("林柏穎", "張桓甄", "陳映騰", "黃詠娸", "游雅婷", "蒲冠吉")]
for f in OUT.rglob("*.html"):
    if f.parent == OUT or f.name == "promo.html": continue
    s = f.read_text()
    for n in {*(x for x in real_names if len(x) > 1 and x != "Harry"), *team, "line-scdn", "sprofile", "@gmail"}:
        if n in s: bad.append(f"{f.name}: 含有「{n}」")
    for hit in re.findall(r"(?<!\d)09(?!00-000-000)\d{2}-?\d{3}-?\d{3}(?!\d)|[\w.+-]+@(?![\w.-]*example)[\w-]+\.[\w.]+|\bHarry\b", s): bad.append(f"{f.name}: 疑似個資 {hit}")
    for u in re.findall(r'(?:"href": |SHOW_TOPIC=)"(\.\./[^"]+)"', s):
        if not (f.parent / u).resolve().exists(): bad.append(f"{f.name}: 找不到 {u}")
    for u in re.findall(r'(?:href|src|data-next|data-prev)="([^"]+)"', s):
        if u.startswith(("#", "data:", "mailto:", "${")): continue
        if u.startswith(("/", "http")) : bad.append(f"{f.name}: 外部或絕對連結 {u}")
        elif not (f.parent / u.split("#")[0]).resolve().exists(): bad.append(f"{f.name}: 找不到 {u}")
shutil.rmtree(TMP)
print(len(pages), "頁，", sum(f.stat().st_size for f in OUT.rglob("*") if f.is_file()) // 1024, "KB")
print("\n".join(sorted(set(bad))[:60]) or "檢查通過")
sys.exit(bool(bad))
