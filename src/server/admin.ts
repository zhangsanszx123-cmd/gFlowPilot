export const adminHtml = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>FlowPilot · 登录管理</title><link rel="stylesheet" href="/ui/style.css"><script src="/admin/app.js" defer></script></head>
<body><header><a class="brand" href="/ui">FlowPilot</a><a href="/ui">返回工作台</a><span id="connection" role="status">正在连接…</span></header><main>
<div class="heading"><h1>登录管理</h1><button id="refresh" class="secondary" disabled>刷新登录状态</button></div>
<div id="notice" role="status" hidden></div>
<section class="results"><form id="cookie-form"><label for="cookies">Google 登录 Cookie</label><textarea id="cookies" rows="8" required maxlength="800000" autocomplete="off" autocapitalize="off" spellcheck="false" aria-describedby="cookie-hint" placeholder="粘贴 Cookie JSON 数组，或 name=value; name2=value2"></textarea>
<p id="cookie-hint" class="hint">支持浏览器扩展导出的 JSON、Playwright cookies JSON 和 Cookie 请求头文本。导入当前 FlowPilot 浏览器后会刷新 Flow。只接受 google.com 及其子域、labs.google 的 Cookie。导入会替换相应域的现有 Cookie。</p>
<div class="cookie-guide" aria-labelledby="cookie-guide-title">
<h2 id="cookie-guide-title">免插件获取 Cookie（Chrome / Edge）</h2>
<p>可以直接复制浏览器请求里的 Cookie 文本，本页支持直接粘贴。</p>
<ol>
<li>在你平时使用的浏览器里打开 <a href="https://flow.google.com/" target="_blank" rel="noopener noreferrer">Google Flow</a>，完成 Google 登录，进入 Flow 项目页面。</li>
<li>按 <strong>F12</strong> 或 <strong>Ctrl + Shift + I</strong> 打开开发者工具，选择 <strong>Network（网络）</strong> 标签，然后按 <strong>Ctrl + R</strong> 刷新 Flow 页面。</li>
<li>在请求列表中点击地址属于 <strong>flow.google.com</strong> 的页面请求（通常类型为 document / 文档）。打开右侧 <strong>Headers（标头）</strong>，展开 <strong>Request Headers（请求标头）</strong>，找到 <strong>Cookie</strong> 或 <strong>cookie</strong> 这一项。</li>
<li>选中并复制 Cookie 后面的<strong>完整值</strong>，形如 <code>SID=…; HSID=…; …</code>。内容可能自动换行，请复制完整值。包含开头的 <code>Cookie:</code> 也可以直接导入。</li>
<li>切回本管理页，把复制的文本粘贴到上方输入框，点击 <strong>保存 Cookie 并刷新</strong>。检测到“Flow 已登录”后，返回工作台点击“刷新模型”。</li>
</ol>
<p>找不到 Cookie 时，请确认已登录，在 Network 中选择 All（全部），重新刷新并查看 Flow 的其他请求。请复制 Request Headers 下的 Cookie 值；Response Headers 下的 Set-Cookie 和整段请求标头有各自的格式，本输入框使用 Cookie 值或 Cookie JSON。</p>
<p>Cookie 文本会按 Google 域的会话 Cookie 导入，无法保留原始有效期。Google 可能要求重新验证，实际登录结果以本页检查为准。开发者工具操作可参考 <a href="https://developer.chrome.com/docs/devtools/network/reference#headers" target="_blank" rel="noopener noreferrer">Chrome 官方说明</a>。</p>
<details><summary>使用扩展获取 Cookie JSON</summary>
<ol>
<li>在你平时使用的 Chrome 或 Edge 中打开 <a href="https://flow.google.com/" target="_blank" rel="noopener noreferrer">Google Flow</a>，登录你的 Google 账号，确认能进入 Flow 项目页面。</li>
<li>打开 <a href="https://cookie-editor.com/" target="_blank" rel="noopener noreferrer">Cookie-Editor 官网</a>，选择 Chrome 或 Edge 的安装入口，安装扩展。安装后切回刚才已登录的 Flow 标签页。</li>
<li>点击浏览器右上角的扩展图标，打开 Cookie-Editor，允许它访问当前网站。</li>
<li>在扩展中点击 <strong>Export（导出）</strong>，选择 <strong>JSON</strong>，复制当前 Flow 网站的完整 Cookie 列表。导出内容通常以 <code>[</code> 开头、以 <code>]</code> 结尾。若下载了 JSON 文件，用记事本打开后全选复制。</li>
<li>把完整 JSON 粘贴到上方输入框，点击下方 <strong>保存 Cookie 并刷新</strong>。看到“Flow 已登录”后，返回工作台点击“刷新模型”。</li>
</ol>
</details>
<p>请从已登录 Flow 的标签页导出当前网站的 Cookie。Cookie 含账号登录凭据，请仅粘贴到此本机管理页。</p>
<details><summary>查看 JSON 格式示例</summary><p>以下为格式示例，使用时请粘贴你实际导出的完整列表。</p><pre><code>[{"name":"SID","value":"这里是导出的实际值","domain":".google.com","path":"/","secure":true,"httpOnly":true}]</code></pre></details>
</div>
<button id="save" class="primary" disabled>保存 Cookie 并刷新</button></form>
<p class="hint">Cookie 输入内容仅发送至本机服务，成功后清空输入框。登录是否生效以刷新检查结果为准。</p>
</section></main></body></html>`;

export const adminScript = String.raw`
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  let token, busy = false;
  function notice(message, error = false) {
    $('notice').textContent = message; $('notice').hidden = false;
    $('notice').className = error ? 'error' : '';
  }
  function lock(value) {
    busy = value; $('save').disabled = value || !token; $('refresh').disabled = value || !token;
    $('cookies').disabled = value;
  }
  async function request(route, body) {
    const response = await fetch(route, {method:'POST', cache:'no-store', headers:{Authorization:'Bearer ' + token, 'Content-Type':'application/json'}, body:body === undefined ? undefined : JSON.stringify(body)});
    const result = await response.json();
    if (!response.ok) throw new Error(result.error?.message || '请求失败');
    return result;
  }
  async function refresh(prefix = '') {
    notice(prefix + '正在检查 Flow 登录…');
    const result = await request('/doctor');
    notice(prefix + (result.signedIn ? 'Flow 已登录。返回工作台后点击刷新模型。' : '尚未检测到 Flow 登录。请检查 Cookie 是否完整、有效，或重新登录 Google 后导出。'), !result.signedIn);
  }
  $('cookie-form').addEventListener('submit', async event => {
    event.preventDefault(); if (busy || !token || !$('cookie-form').reportValidity()) return;
    lock(true); $('save').textContent = '正在保存并刷新…'; notice('正在导入 Cookie…');
    try {
      await request('/auth/cookies', {cookies:$('cookies').value});
      $('cookies').value = '';
      try { await refresh('Cookie 已导入。'); }
      catch (error) { notice('Cookie 已导入，登录检查失败。' + error.message, true); }
    } catch (error) { notice(error.message, true); }
    finally { lock(false); $('save').textContent = '保存 Cookie 并刷新'; }
  });
  $('refresh').addEventListener('click', async () => {
    if (busy || !token) return; lock(true);
    try { await refresh(); } catch (error) { notice(error.message, true); }
    finally { lock(false); }
  });
  window.addEventListener('pagehide', () => { token = undefined; $('cookies').value = ''; });
  (async () => {
    try {
      const response = await fetch('/ui/session', {method:'POST', cache:'no-store'});
      if (!response.ok) throw new Error('请使用本机地址打开管理页。');
      token = (await response.json()).token; $('connection').textContent = '本地服务已连接'; lock(false);
    } catch (error) { notice(error.message, true); }
  })();
})();`;
