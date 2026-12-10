// snapdoc — 截图/图片 → 结构化 Markdown
// https://snapdoc.cove778.com
// 单文件 Cloudflare Worker + Gemini 多模态；模型与端点都可用环境变量切换。

const PAGE = `<!doctype html>
<html lang="zh-CN"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="description" content="把截图变成结构化 Markdown 表格与要点">
<title>snapdoc · 截图转结构化</title>
<style>
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
:root{--ink:#0f1115;--sub:#6b7280;--line:#e6e8ec;--blue:#2f6bff;--bg:#fbfcfd}
html,body{margin:0;background:var(--bg);color:var(--ink);
font:16px/1.6 -apple-system,BlinkMacSystemFont,"SF Pro SC","PingFang SC",system-ui,sans-serif}
.wrap{max-width:820px;margin:0 auto;padding:44px 20px 80px}
header{margin-bottom:26px}
h1{font-size:27px;letter-spacing:-.5px;margin:0 0 6px;font-weight:650}
h1 em{font-style:normal;color:var(--blue)}
p.lede{color:var(--sub);font-size:14.5px;margin:0}
.card{background:#fff;border:1px solid var(--line);border-radius:20px;padding:22px;
box-shadow:0 1px 2px rgba(16,24,40,.04),0 8px 24px -18px rgba(16,24,40,.2)}
#drop{border:1.5px dashed #d7dbe0;border-radius:16px;padding:34px 18px;text-align:center;
transition:.18s ease;cursor:pointer;background:#fcfdfe}
#drop.hot{border-color:var(--blue);background:#f2f6ff;transform:scale(.995)}
#drop .ic{font-size:30px;line-height:1;margin-bottom:8px}
#drop .t{font-weight:600;font-size:15.5px}
#drop .d{color:#98a1ad;font-size:12.5px;margin-top:5px}
.modes{display:flex;gap:8px;flex-wrap:wrap;margin:16px 0 0}
.modes button{border:1px solid var(--line);background:#fff;color:var(--sub);font:inherit;
font-size:13.5px;padding:7px 14px;border-radius:999px;cursor:pointer;transition:.15s}
.modes button.on{background:#eaf1ff;border-color:#c9dbff;color:#1d4ed8;font-weight:600}
.preview{margin-top:16px;display:none;gap:14px;align-items:center}
.preview img{max-height:120px;border-radius:12px;border:1px solid var(--line)}
.preview .meta{font-size:13px;color:var(--sub)}
.go{margin-top:18px;width:100%;border:0;background:var(--ink);color:#fff;font:inherit;font-weight:600;
padding:14px;border-radius:14px;cursor:pointer;transition:.15s}
.go:disabled{opacity:.45;cursor:default}
.go:active:not(:disabled){transform:scale(.994)}
.out{margin-top:22px;display:none}
.out.show{display:block;animation:in .24s ease}
@keyframes in{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
.out .bar{display:flex;justify-content:space-between;align-items:center;margin-bottom:10px}
.out .bar span{font-size:12.5px;color:var(--sub);letter-spacing:.02em;text-transform:uppercase}
.out .bar button{border:1px solid var(--line);background:#fff;font:inherit;font-size:13px;
padding:6px 12px;border-radius:9px;cursor:pointer;color:var(--sub)}
pre{margin:0;background:#fff;border:1px solid var(--line);border-radius:16px;padding:18px;
overflow:auto;font:13.5px/1.7 ui-monospace,SFMono-Regular,Menlo,monospace;white-space:pre-wrap;word-break:break-word}
.err{color:#c0303a;font-size:14px;margin-top:14px;display:none}
footer{margin-top:34px;color:#a3aab4;font-size:12.5px;text-align:center}
footer a{color:#a3aab4}
</style></head><body>
<div class="wrap">
<header>
<h1>snapdoc <em>·</em> 截图转结构化</h1>
<p class="lede">上传一张截图，返回 Markdown —— 表格、账单明细、日志要点，看得见的东西都能整理。</p>
</header>

<div class="card">
  <div id="drop">
    <div class="ic">🖼</div>
    <div class="t">拖进来，或点击选择图片</div>
    <div class="d">PNG / JPG / WebP · 单张 ≤ 8MB · 也可直接 ⌘V 粘贴</div>
  </div>
  <input type="file" id="file" accept="image/*" hidden>
  <div class="modes" id="modes">
    <button data-m="auto" class="on">自动判断</button>
    <button data-m="table">只要表格</button>
    <button data-m="receipt">账单/收据</button>
    <button data-m="log">日志/报错</button>
  </div>
  <div class="preview" id="preview"><img id="thumb" alt=""><div class="meta" id="pmeta"></div></div>
  <div id="ts" style="margin-top:14px"></div>
  <button class="go" id="go" disabled>开始提取</button>
  <div class="err" id="err"></div>
</div>

<div class="out" id="out">
  <div class="bar"><span>Markdown</span><button id="copy">复制</button></div>
  <pre id="md"></pre>
</div>

<footer>图片来源只用于本次识别，不落盘 · 由 Gemini 多模态驱动</footer>
</div>
<script>
var drop=document.getElementById('drop'),file=document.getElementById('file'),
go=document.getElementById('go'),thumb=document.getElementById('thumb'),
preview=document.getElementById('preview'),pmeta=document.getElementById('pmeta'),
err=document.getElementById('err'),out=document.getElementById('out'),
md=document.getElementById('md'),mode='auto',payload=null;

document.getElementById('modes').onclick=function(e){
  var b=e.target.closest('button'); if(!b) return;
  mode=b.dataset.m;
  Array.prototype.forEach.call(this.children,function(x){x.classList.toggle('on',x===b);});
};

drop.onclick=function(){file.click();};
file.onchange=function(){if(file.files[0]) prep(file.files[0]); file.value='';};
['dragenter','dragover'].forEach(function(t){drop.addEventListener(t,function(e){e.preventDefault();drop.classList.add('hot');});});
['dragleave','drop'].forEach(function(t){drop.addEventListener(t,function(e){e.preventDefault();drop.classList.remove('hot');});});
drop.addEventListener('drop',function(e){if(e.dataTransfer.files[0]) prep(e.dataTransfer.files[0]);});
window.addEventListener('paste',function(e){
  var items=(e.clipboardData||{}).items||[];
  for(var i=0;i<items.length;i++){ if(items[i].type.indexOf('image')===0){ prep(items[i].getAsFile()); break; } }
});

function shrink(f,cb){
  var url=URL.createObjectURL(f), im=new Image();
  im.onload=function(){
    var max=1600, w=im.width, h=im.height;
    if(w>max||h>max){ var r=Math.min(max/w,max/h); w=Math.round(w*r); h=Math.round(h*r); }
    var c=document.createElement('canvas'); c.width=w; c.height=h;
    c.getContext('2d').drawImage(im,0,0,w,h);
    URL.revokeObjectURL(url);
    cb(c.toDataURL('image/jpeg',0.86), w, h);
  };
  im.onerror=function(){ URL.revokeObjectURL(url); cb(null); };
  im.src=url;
}

function prep(f){
  if(!f){ return; }
  if(f.type.indexOf('image/')!==0){ showErr('这个不是图片文件。'); return; }
  showErr('');
  shrink(f,function(data,w,h){
    if(!data){ showErr('这张图片读不了，换一张试试。'); return; }
    payload=data;
    thumb.src=data; preview.style.display='flex';
    pmeta.textContent=f.name+' · '+w+'×'+h+' · '+Math.round(data.length*0.75/1024)+' KB 上传';
    go.disabled=false;
  });
}

function showErr(t){ err.textContent=t; err.style.display=t?'block':'none'; }

// Turnstile：managed 模式，只有可疑流量才会弹验证
var TSKEY='__SITEKEY__', tsToken='', tsId=null;
window.onTurnstileLoad=function(){
  if(!TSKEY||!window.turnstile) return;
  tsId=turnstile.render('#ts',{sitekey:TSKEY,appearance:'interaction-only',
    callback:function(t){tsToken=t;},
    'error-callback':function(){tsToken='';},
    'timeout-callback':function(){tsToken='';}});
};
function withToken(cb){
  if(!TSKEY||tsToken){ cb(tsToken); return; }
  try{ if(tsId!==null) turnstile.execute(tsId); }catch(e){}
  var waited=0;
  var iv=setInterval(function(){
    waited+=200;
    if(tsToken||waited>8000){ clearInterval(iv); cb(tsToken); }
  },200);
}

go.onclick=function(){
  if(!payload) return;
  go.disabled=true; go.textContent='识别中…'; showErr(''); out.classList.remove('show');
  withToken(function(tok){
  fetch('/api/extract',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({image:payload,mode:mode,ts:tok})})
  .then(function(r){ return r.json().then(function(j){ return {ok:r.ok,j:j}; }); })
  .then(function(res){
    if(!res.ok){ throw new Error(res.j.error||'请求失败'); }
    md.textContent=res.j.text; out.classList.add('show');
  })
  .catch(function(e){ showErr(e.message||'出错了'); })
  .finally(function(){
    go.disabled=false; go.textContent='开始提取';
    if(tsId!==null){ tsToken=''; try{ turnstile.reset(tsId); }catch(e){} }
  });
  });
};

document.getElementById('copy').onclick=function(){
  navigator.clipboard.writeText(md.textContent);
  this.textContent='已复制'; var b=this; setTimeout(function(){b.textContent='复制';},1200);
};
</script>
<script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=onTurnstileLoad" async defer></script>
</body></html>`;

const PROMPTS = {
  auto: '把图片里的内容整理成结构化 Markdown。规则：表格就输出 Markdown 表格；界面/截图就输出「标题 + 关键信息列表 + 可见原文」；不清楚的地方写 [看不清]；不要解释你的做法，只输出 Markdown 本身。',
  table: '只输出 Markdown 表格：把图片中所有可识别的表格/对齐数据原样还原成表格，保留列名与单位；没有表格时把最像表格的内容整理成三列。不要任何额外文字。',
  receipt: '这是一张账单/收据/订单截图。输出 Markdown：一行摘要（商户 · 日期 · 总额），然后一张明细表（项目 / 数量 / 单价 / 小计），最后一行备注（支付方式、单号）。缺失的写 [看不清]。只输出 Markdown。',
  log: '这是一张日志/报错/系统信息截图。输出 Markdown：一行结论（发生了什么），然后要点列表（关键报错、涉及组件、时间、版本），再给原文代码块。只输出 Markdown。',
};

function json(o, status) {
  return new Response(JSON.stringify(o), {
    status: status || 200,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

async function tsOk(env, token, ip) {
  if (!env.TURNSTILE_SECRET) return true;
  if (!token) return false;
  try {
    const body = new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: String(token), remoteip: ip });
    const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body });
    const j = await r.json();
    return !!j.success;
  } catch (e) {
    return false;
  }
}

async function rateOk(env, ip) {
  if (!env.RATE) return true;
  const day = new Date().toISOString().slice(0, 10);
  const key = 'r:' + ip + ':' + day;
  const cur = parseInt((await env.RATE.get(key)) || '0', 10);
  if (cur >= (parseInt(env.DAILY_LIMIT || '20', 10))) return false;
  await env.RATE.put(key, String(cur + 1), { expirationTtl: 90000 });

  // 全站日上限：防止换 IP 轮换把上游 key 烧光
  const gkey = 'g:' + day;
  const gcur = parseInt((await env.RATE.get(gkey)) || '0', 10);
  if (gcur >= (parseInt(env.GLOBAL_LIMIT || '200', 10))) return false;
  await env.RATE.put(gkey, String(gcur + 1), { expirationTtl: 90000 });
  return true;
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);

    if (url.pathname === '/') {
      const html = PAGE.replace('__SITEKEY__', env.TURNSTILE_SITEKEY || '');
      return new Response(html, {
        headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' },
      });
    }

    if (url.pathname === '/health') {
      return json({ ok: true, model: env.MODEL || 'gemini-3.8-flash' });
    }

    if (url.pathname === '/api/extract' && req.method === 'POST') {
      try {
        const ip = req.headers.get('cf-connecting-ip') || 'anon';
        if (!(await rateOk(env, ip))) return json({ error: '今天的额度用完了，明天再来' }, 429);

        const body = await req.json();
        const dataUrl = body && body.image;
        if (typeof dataUrl !== 'string' || dataUrl.indexOf('data:image/') !== 0) {
          return json({ error: '缺少图片数据' }, 400);
        }
        if (!(await tsOk(env, body.ts, ip))) return json({ error: '人机验证没通过，刷新页面再试' }, 403);
        const comma = dataUrl.indexOf(',');
        const mime = dataUrl.slice(5, dataUrl.indexOf(';'));
        const b64 = dataUrl.slice(comma + 1);
        if (b64.length > 11 * 1024 * 1024) return json({ error: '图片太大了，压缩后再试' }, 413);

        const model = env.MODEL || 'gemini-3.8-flash';
        const prompt = PROMPTS[body.mode] || PROMPTS.auto;
        const res = await fetch(
          'https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent?key=' + env.GEMINI_API_KEY,
          {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }, { inline_data: { mime_type: mime, data: b64 } }] }],
              generationConfig: { temperature: 0.2, maxOutputTokens: 2048 },
            }),
          }
        );
        const data = await res.json();
        if (!res.ok) {
          if (res.status === 429) return json({ error: '今天的免费额度用完了，明天再来' }, 429);
          const msg = (data && data.error && data.error.message) || ('上游返回 ' + res.status);
          return json({ error: msg }, 502);
        }
        const cand = data.candidates && data.candidates[0];
        const text = ((cand && cand.content && cand.content.parts) || []).map(p => p.text || '').join('').trim();
        if (!text) return json({ error: '模型没有返回内容，换一张或换个模式试试' }, 502);
        return json({ text });
      } catch (e) {
        return json({ error: String((e && e.message) || e) }, 500);
      }
    }

    return new Response('not found', { status: 404 });
  },
};
