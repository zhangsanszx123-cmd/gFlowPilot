/** Local, dependency-free image workbench. Secrets are obtained only by a same-origin POST. */
export const uiHtml = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>FlowPilot · 创作工作台</title><link rel="stylesheet" href="/ui/style.css"><script src="/ui/app.js" defer></script></head>
<body><header><a class="brand" href="/ui"><span class="brand-mark" aria-hidden="true">F</span>FlowPilot<span class="local">本地工作台</span></a><a class="text-button" href="/docs">API 文档</a><span id="connection" role="status">正在连接…</span></header>
<main><div class="heading"><div><p class="eyebrow">把想法交给画面</p><h1>今天，想画什么？</h1></div><button id="check" class="secondary">检查 Flow 登录</button></div>
<div id="notice" role="status" hidden></div>
<p><a href="/admin">Google Cookie 登录管理</a></p>
<div class="workspace"><section class="compose" aria-labelledby="compose-title"><div class="section-heading"><h2 id="compose-title">创作设置</h2><span id="mode-label">图片生成</span></div>
<form id="generate"><label for="type">创作类型</label><select id="type"><option value="image">生成图片</option><option value="video">生成视频</option></select><label for="prompt">画面描述</label><textarea id="prompt" required maxlength="20000" rows="7" placeholder="描述主体、场景、动作、画风与镜头运动。"></textarea>
<div class="field-heading"><label for="model">生成模型</label><button type="button" id="refresh-models" class="text-button">刷新模型</button></div><select id="model" required disabled><option value="">正在读取 Flow 模型…</option></select><p id="model-note" class="hint">模型来自当前登录的 Flow 账号。</p>
<div class="fields"><div><label for="ratio">画面比例</label><select id="ratio" required disabled></select></div><div><label for="outputs">生成数量</label><select id="outputs"><option value="1">1 张</option><option value="2">2 张</option><option value="3">3 张</option><option value="4">4 张</option></select></div></div>
<div id="video-settings" class="fields" hidden><div><label for="resolution">视频分辨率</label><select id="resolution"></select></div><div><label for="duration">视频时长</label><select id="duration"></select></div></div>
<details><summary>更多设置</summary><label for="project">Flow 项目名称或 ID（可选）</label><input id="project" placeholder="留空使用独立的并行 Worker 项目"><label for="quality">下载画质</label><select id="quality"><option value="original">原始图片</option><option value="1080p">2K 放大</option><option value="4k">4K 放大（需账号支持）</option></select><label for="max-credits">本次积分上限</label><input id="max-credits" type="number" min="0" step="1" value="0" required><p class="hint">图片默认 0，视频默认 20；超过上限时会阻止生成。</p></details>
<label id="video-consent" class="consent" hidden><input id="accept-video" type="checkbox">我确认本次视频生成会消耗 Flow 积分</label><button id="submit" class="primary" disabled>生成图片</button><p id="submit-note" class="hint">点击后会向 Flow 提交生成，占用账号额度。</p></form></section>
<section class="results" aria-labelledby="results-title"><div class="section-heading"><h2 id="results-title">生成结果</h2><button id="refresh-jobs" class="text-button">刷新任务</button></div><div id="job-heading" class="job-heading"><span>选择历史任务，或开始一次新的创作。</span></div><div id="gallery" class="gallery"><div class="empty"><svg aria-hidden="true" viewBox="0 0 100 80"><rect x="12" y="8" width="76" height="64" rx="6"/><circle cx="65" cy="28" r="7"/><path d="M13 62 36 35 54 55 64 45 87 66"/></svg><h3>第一张画面，从这里开始</h3><p>生成完成后，图片会显示在这里，<br>并自动保存到本地输出目录。</p></div></div><pre id="job-error" class="error-detail" hidden></pre><p id="job-prompt" class="job-prompt" hidden></p><div class="history-heading"><h3>最近任务</h3><span>自动更新</span></div><div id="jobs" class="jobs"><p class="hint">正在读取任务…</p></div>
<details class="recover"><summary>找回已生成的素材</summary><p class="hint">生成成功但下载失败时，用原媒体 ID 下载，不再次生成。</p><form id="recover"><label for="media-id">媒体 ID</label><input id="media-id" required placeholder="错误信息中的媒体 ID"><label for="media-project">Flow 项目名称或 ID</label><input id="media-project" required placeholder="原素材所在的项目"><button class="secondary" id="recover-submit">下载原文件</button></form></details></section></div>
<footer>图片和视频留在你的电脑上。FlowPilot 使用你已登录的 Flow 浏览器。</footer></main></body></html>`;

export const uiCss = String.raw`
.cookie-guide{margin-top:20px;padding:18px;border:1px solid var(--line);border-radius:8px;background:var(--paper);font-size:14px;line-height:1.8;overflow-wrap:anywhere}.cookie-guide h2{font-size:15px}.cookie-guide ol{padding-left:22px;margin:12px 0}.cookie-guide li+li{margin-top:10px}.cookie-guide p{margin:10px 0 0}.cookie-guide pre{white-space:pre-wrap;overflow-wrap:anywhere;font-size:12px}.cookie-guide details{margin-top:12px;padding-top:12px}
:root{color-scheme:light;--bg:#f2f4f8;--paper:#fff;--ink:#202c43;--muted:#5c687b;--line:#dbe0e9;--accent:#425bd8;--pale:#eaf0ff;--error:#a32c3b;--green:#20644d;font-family:"Segoe UI","Microsoft YaHei",sans-serif;color:var(--ink);background:var(--bg);font-size:15px}
*{box-sizing:border-box}body{margin:0}button,input,select,textarea{font:inherit}button,a,summary{touch-action:manipulation}button,summary{cursor:pointer}button{min-height:44px;border:0;border-radius:7px;padding:10px 16px;font-weight:600;transition:background .15s}button:disabled{cursor:wait;opacity:.55}a{color:var(--accent)}:focus-visible{outline:3px solid var(--accent);outline-offset:3px}header{height:80px;padding:0 5vw;display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid var(--line);background:var(--paper);gap:16px}.brand{display:flex;align-items:center;gap:12px;font-size:23px;font-weight:750;color:var(--ink);text-decoration:none}.brand-mark{display:grid;place-items:center;width:35px;height:35px;background:var(--accent);color:white;border-radius:11px 3px 11px 3px;font-style:italic;font-size:26px}.local{font-size:12px;font-weight:500;color:var(--muted);border-left:1px solid var(--line);padding-left:15px;margin-left:6px}#connection{font-size:13px;color:var(--muted)}#connection.ready{color:var(--green)}main{max-width:1370px;margin:auto;padding:42px 5vw 20px}.heading{display:flex;align-items:center;justify-content:space-between;gap:16px;margin-bottom:28px}.eyebrow{margin:0 0 7px;color:var(--muted);font-size:14px}h1{font-size:31px;letter-spacing:-1px;line-height:1.35;margin:0}h2{font-size:17px;margin:0}h3{font-size:15px;margin:0}.workspace{display:grid;grid-template-columns:minmax(300px,390px) minmax(0,1fr);background:var(--paper);border:1px solid var(--line);border-radius:12px;overflow:hidden}.compose{padding:25px;border-right:1px solid var(--line)}.results{padding:25px;min-width:0}.section-heading{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:22px}.section-heading>span{font-size:12px;color:var(--muted)}label{display:block;font-weight:600;font-size:14px;margin:17px 0 8px}form>label:first-child{margin-top:0}input,select,textarea{width:100%;border:1px solid #c7cedb;border-radius:7px;background:#fff;color:var(--ink);padding:11px 12px;min-height:44px}textarea{resize:vertical;line-height:1.7;min-height:160px}textarea::placeholder,input::placeholder{color:#6b7586}input:focus,textarea:focus,select:focus{border-color:var(--accent)}.field-heading{display:flex;align-items:center;justify-content:space-between;margin-top:13px}.field-heading label{margin:0}.text-button{color:var(--accent);background:transparent;font-size:13px;padding:8px 5px}.text-button:hover{background:var(--pale)}.hint{color:var(--muted);font-size:12px;line-height:1.65;margin:8px 0 0}.fields{display:grid;grid-template-columns:1fr 1fr;gap:14px}.primary{background:var(--accent);color:#fff;width:100%;margin-top:24px;min-height:49px;font-size:16px}.primary:hover{background:#3048c0}.secondary{background:#edf0f6;border:1px solid var(--line);color:var(--ink);font-size:13px}.secondary:hover{background:#e1e7f2}details{border-top:1px solid var(--line);margin-top:24px;padding-top:17px}summary{font-size:13px;font-weight:600;min-height:30px}.job-heading{display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:32px;margin-bottom:14px;font-size:13px;color:var(--muted)}.badge{display:inline-flex;align-items:center;border-radius:5px;padding:5px 9px;font-size:12px;background:#edf0f6;color:var(--muted);white-space:nowrap}.badge.done{background:#e8f4ed;color:var(--green)}.badge.running,.badge.downloading,.badge.queued{background:var(--pale);color:#334ab8}.badge.failed,.badge.interrupted{background:#fbecef;color:var(--error)}.gallery{background:#f6f7fa;border:1px solid var(--line);border-radius:8px;min-height:320px;display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:15px;padding:18px;align-items:start}.empty{min-height:282px;display:flex;align-items:center;justify-content:center;flex-direction:column;text-align:center;grid-column:1/-1}.empty svg{width:84px;height:70px;stroke:#8a98bd;stroke-width:2;fill:none;margin-bottom:17px}.empty h3{font-size:17px;font-weight:600}.empty p{font-size:13px;color:var(--muted);line-height:1.8;margin:10px 0 0}.result-item{margin:0;min-width:0}.result-item img,.result-item video{display:block;width:100%;max-height:430px;object-fit:contain;border-radius:5px;background:#e7ebf2}.result-item figcaption{padding-top:10px;display:flex;gap:10px;flex-wrap:wrap;justify-content:space-between}.download{min-height:38px;font-size:13px;font-weight:600}.file-path{display:block;font-size:11px;color:var(--muted);overflow-wrap:anywhere;margin:7px 0}.job-prompt{font-size:13px;color:var(--muted);line-height:1.7;white-space:pre-wrap;overflow-wrap:anywhere;margin:16px 0;max-height:130px;overflow:auto}.error-detail{font:12px/1.7 "Segoe UI","Microsoft YaHei",sans-serif;white-space:pre-wrap;overflow-wrap:anywhere;background:#fff1f3;color:var(--error);padding:14px;border-radius:7px;margin-top:14px}.history-heading{display:flex;align-items:center;justify-content:space-between;margin:25px 0 10px}.history-heading span{font-size:12px;color:var(--muted)}.jobs{min-width:0;grid-template-columns:minmax(0,1fr);display:grid;gap:4px;max-height:295px;overflow:auto}.job-row{min-width:0;background:transparent;width:100%;text-align:left;border-radius:5px;display:flex;align-items:center;gap:12px;font-weight:400;padding:11px 9px}.job-row:hover,.job-row[aria-pressed=true]{background:#eef2fc}.job-row .job-copy{min-width:0;flex:1}.job-row strong{font-size:13px;font-weight:500;display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.job-row small{display:block;font-size:11px;color:var(--muted);margin-top:5px}.recover .secondary{margin-top:15px}#notice{border:1px solid #d3defd;background:var(--pale);color:#273d9a;line-height:1.6;padding:12px 16px;border-radius:7px;margin-bottom:20px;font-size:13px;white-space:pre-wrap;overflow-wrap:anywhere}#notice.error{background:#fff1f3;color:var(--error);border-color:#efcad2}footer{padding:20px 0;color:var(--muted);font-size:12px}.consent{display:flex;align-items:flex-start;gap:10px;line-height:1.7;color:var(--muted);font-weight:400}.consent input{width:18px;min-height:18px;height:18px;margin-top:3px;flex-shrink:0}[hidden]{display:none!important}@media(max-width:800px){main{padding:26px 20px}.workspace{grid-template-columns:1fr}.compose{border-right:0;border-bottom:1px solid var(--line)}header{padding:0 20px}.heading h1{font-size:25px}.local{display:none}}@media(max-width:430px){main{padding:22px 12px}.heading{align-items:flex-start}.compose,.results{padding:20px 16px}.brand{font-size:20px}.gallery{min-height:260px}.empty{min-height:220px}.heading .secondary{max-width:110px}header{padding:0 14px}#connection{font-size:12px}}@media(prefers-reduced-motion:reduce){*{transition:none!important}}
`;

export const uiScript = String.raw`
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const active = new Set(['queued', 'running', 'downloading']);
  const labels = {queued:'排队中',running:'生成中',downloading:'下载中',done:'已完成',failed:'失败',cancelled:'已取消',interrupted:'已中断'};
  let accountBusy = false;
  let token, allModels = [], models = [], jobs = [], selected, pollTimer, loading = false, submitting = false, uncertain = false, selectionVersion = 0, renderKey = '';
  let blobUrls = [];
  const notify = (text, error = false) => { $('notice').textContent = text; $('notice').className = error ? 'error' : ''; $('notice').hidden = !text; };
  function node(tag, text, cls) { const el = document.createElement(tag); if (text !== undefined) el.textContent = text; if (cls) el.className = cls; return el; }
  async function api(route, options = {}) {
    const response = await fetch(route, { ...options, cache: 'no-store', headers: {Authorization:'Bearer ' + token, ...(options.body ? {'Content-Type':'application/json; charset=utf-8'} : {}), ...options.headers} });
    if (!response.ok) { const body = await response.json().catch(() => ({})); throw new Error(body.error?.message || ('请求失败：' + response.status)); }
    return response;
  }
  const json = async (route, options) => (await api(route, options)).json();
  function updateSubmit() { $('submit').disabled = !token || !models.length || loading || accountBusy || submitting || uncertain || !$('model').value || ($('type').value === 'video' && !$('accept-video').checked); }
  function updateRatios() {
    const model = models.find(m => m.name === $('model').value), previous = $('ratio').value;
    $('ratio').replaceChildren();
    for (const ratio of model?.ratios || []) $('ratio').append(new Option(ratio, ratio));
    if (model?.ratios.includes(previous)) $('ratio').value = previous;
    else if (model?.ratios.includes('9:16')) $('ratio').value = '9:16';
    $('ratio').disabled = !model?.ratios.length;
    const video = $('type').value === 'video';
    $('video-settings').hidden = !video;
    for (const [id, values] of [['resolution',model?.resolutions || []], ['duration', model?.durations || []]]) {
      const previous = $(id).value; $(id).replaceChildren();
      if (!values.length) $(id).append(new Option('使用 Flow 默认值', ''));
      for (const value of values) $(id).append(new Option(String(value) + (id === 'duration' ? ' 秒' : ''), String(value)));
      if (values.some(v => String(v) === previous)) $(id).value = previous;
      $(id).disabled = !video || !values.length;
    }
    updateCost(); updateSubmit();
  }
  function updateCost() {
    const model = models.find(m => m.name === $('model').value);
    const resolution = $('resolution').value, duration = $('duration').value;
    const costs = model?.credits;
    const cost = typeof costs === 'number' ? costs : costs?.[resolution + '-' + duration + 's'] ?? costs?.[resolution] ?? costs?.[duration + 's'];
    $('model-note').textContent = model ? (cost === undefined ? '以提交时 Flow 报价为准。' : '本次预计 ' + (cost * Number($('outputs').value)) + ' 积分，以提交时 Flow 报价为准。') : '模型来自当前登录的 Flow 账号。';
    updateSubmit();
  }
  async function loadModels() {
    loading = true; updateSubmit(); $('refresh-models').disabled = true; $('refresh-models').textContent = '读取中…';
    try {
      const previous = $('model').value;
      allModels = await json('/models');
      populateModels(previous);
    } catch (error) { if (!models.length) { $('model').replaceChildren(new Option('模型读取失败，请刷新', '')); } notify(error.message, true); }
    finally { loading = false; $('refresh-models').disabled = false; $('refresh-models').textContent = '刷新模型'; updateSubmit(); }
  }
  function populateModels(previous) {
    const video = $('type').value === 'video';
    models = allModels.filter(m => m.kind === $('type').value);
    $('model').replaceChildren();
    for (const model of models) $('model').append(new Option(model.name, model.name));
    const preferred = video ? 'Veo 3.1 - Lite' : 'Nano Banana 2.1';
    if (models.some(m => m.name === previous)) $('model').value = previous;
    else if (models.some(m => m.name === preferred)) $('model').value = preferred;
    if (!models.length) { $('model').append(new Option('暂无可用模型', '')); notify('未返回可用模型，请检查登录后刷新。', true); }
    $('model').disabled = !models.length; updateRatios();
  }
  function changeType() {
    const video = $('type').value === 'video';
    $('mode-label').textContent = video ? '视频生成' : '图片生成';
    $('submit').textContent = video ? '生成视频' : '生成图片';
    $('video-consent').hidden = !video; $('accept-video').checked = false;
    $('max-credits').value = video ? '20' : '0';
    $('submit-note').textContent = video ? '视频会消耗 Flow 积分，请确认参数和上限后提交。' : '点击后会向 Flow 提交生成，占用账号额度。';
    Array.from($('outputs').options).forEach(o => o.textContent = o.value + (video ? ' 条' : ' 张'));
    $('quality').options[0].textContent = video ? '原始视频' : '原始图片';
    $('quality').options[1].textContent = video ? '1080p 放大' : '2K 放大';
    populateModels();
  }
  function badge(status) { return node('span', labels[status] || status, 'badge ' + status); }
  function releaseImages() { blobUrls.forEach(url => URL.revokeObjectURL(url)); blobUrls = []; }
  async function showJob(job) {
    selected = job.id;
    const key = JSON.stringify([job.id, job.status, job.error, job.results]);
    if (key === renderKey) return;
    renderKey = key; const version = ++selectionVersion; releaseImages();
    $('job-heading').replaceChildren(badge(job.status), node('span', new Date(job.createdAt).toLocaleString('zh-CN')));
    $('job-error').hidden = !job.error; $('job-error').textContent = job.error ? job.error.code + '\n' + job.error.message : '';
    $('job-prompt').hidden = !job.request.prompt; $('job-prompt').textContent = job.request.prompt || '';
    $('gallery').replaceChildren();
    if (!job.results.length) {
      const box = node('div', undefined, 'empty'); box.append(node('h3', active.has(job.status) ? '画面正在准备中' : (job.status === 'failed' ? '任务未完成' : '暂无可预览文件')), node('p', active.has(job.status) ? '完成后会自动显示，请勿重复提交。' : '下载失败时，可在下方用媒体 ID 找回原图。')); $('gallery').append(box);
    }
    for (const [index, result] of job.results.entries()) {
      const figure = node('figure', undefined, 'result-item'); const info = node('p', '正在读取文件…', 'hint'); figure.append(info); $('gallery').append(figure);
      try {
        const response = await api('/jobs/' + encodeURIComponent(job.id) + '/files/' + index);
        const blob = await response.blob(); if (version !== selectionVersion) return;
        const url = URL.createObjectURL(blob); blobUrls.push(url);
        const media = node(result.type === 'video' ? 'video' : 'img'); media.src = url;
        if (result.type === 'video') media.controls = true; else media.alt = '生成结果 ' + (index + 1);
        const caption = node('figcaption'); const link = node('a', result.type === 'video' ? '下载视频' : '下载图片', 'download'); link.href = url; link.download = result.path.split(/[\\/]/).pop(); caption.append(link);
        const file = node('span', result.path, 'file-path'); figure.replaceChildren(media, caption, file);
      } catch (error) { info.textContent = '读取文件失败：' + error.message; }
    }
  }
  function renderJobs() {
    $('jobs').replaceChildren();
    if (!jobs.length) $('jobs').append(node('p', '还没有任务。开始一次创作吧。', 'hint'));
    for (const job of jobs.slice(0, 20)) {
      const row = node('button', undefined, 'job-row'); row.type = 'button'; row.setAttribute('aria-pressed', String(job.id === selected));
      const copy = node('span', undefined, 'job-copy'); copy.append(node('strong', job.request.prompt || '恢复下载原图'), node('small', (job.profile || 'default') + ' · ' + (job.request.model || '下载任务') + ' · ' + new Date(job.createdAt).toLocaleTimeString('zh-CN')));
      row.append(copy, badge(job.status)); row.addEventListener('click', () => { void showJob(job); renderJobs(); }); $('jobs').append(row);
    }
  }
  async function refreshJobs() {
    jobs = await json('/jobs');
    if (!selected && jobs.length) selected = jobs[0].id;
    renderJobs(); const job = jobs.find(j => j.id === selected); if (job) await showJob(job);
  }
  async function poll() {
    try { await refreshJobs(); } catch (error) { notify('任务查询失败：' + error.message + '。请检查服务，勿重复提交。', true); }
    pollTimer = setTimeout(poll, 4000);
  }
  async function submit(route, body, button) {
    if (accountBusy || submitting || uncertain) return;
    submitting = true; button.disabled = true; updateSubmit(); notify('正在提交，请稍候…');
    try {
      const job = await json(route, {method:'POST',body:JSON.stringify(body)}); selected = job.id; renderKey = ''; notify('任务已提交，编号：' + job.id); await refreshJobs();
    } catch (error) {
      // A lost response does not prove Flow did not accept the task. Never offer a one-click retry.
      uncertain = true; notify('提交或查询未完成：' + error.message + '\n请先在最近任务或 Flow 页面核查。为避免重复生成，本页已暂停提交；核查后刷新页面。', true);
    } finally { submitting = false; button.disabled = uncertain; updateSubmit(); }
  }
  $('type').addEventListener('change', changeType);
  $('accept-video').addEventListener('change', updateSubmit);
  ['resolution','duration','outputs'].forEach(id => $(id).addEventListener('change', updateCost));
  $('model').addEventListener('change', updateRatios);
  $('refresh-models').addEventListener('click', () => void loadModels());
  $('refresh-jobs').addEventListener('click', () => { void refreshJobs().catch(error => notify(error.message, true)); });
  $('generate').addEventListener('submit', event => {
    event.preventDefault(); if (!$('generate').reportValidity()) return;
    if ($('type').value === 'video' && !$('accept-video').checked) return;
    const prompt = $('prompt').value.trim(); if (!prompt) { $('prompt').focus(); return; }
    void submit('/jobs', {type:$('type').value,prompt,...($('type').value === 'video' ? {...($('resolution').value ? {resolution:$('resolution').value} : {}),...($('duration').value ? {duration:Number($('duration').value)} : {})} : {}),model:$('model').value,ratio:$('ratio').value,outputs:Number($('outputs').value),upscale:$('quality').value,maxCredits:Number($('max-credits').value),...($('project').value.trim() ? {project:$('project').value.trim()} : {})}, $('submit'));
  });
  $('recover').addEventListener('submit', event => { event.preventDefault(); if ($('recover').reportValidity()) void submit('/media/download', {mediaId:$('media-id').value.trim(),project:$('media-project').value.trim(),upscale:'original'}, $('recover-submit')); });
  $('check').addEventListener('click', async () => {
    $('check').disabled = true; notify('正在检查 Flow 登录…');
    try { const result = await json('/doctor', {method:'POST'}); notify(result.signedIn ? 'Flow 已登录，可以开始生图。' : '尚未登录 Flow。请在终端运行 flowpilot login，登录后关闭窗口再检查。', !result.signedIn); }
    catch (error) { notify(error.message, true); } finally { $('check').disabled = false; }
  });
  window.addEventListener('pagehide', () => { clearTimeout(pollTimer); releaseImages(); token = undefined; });
  async function init() {
    try {
      const response = await fetch('/ui/session', {method:'POST', cache:'no-store'});
      if (!response.ok) throw new Error('无法建立本地会话，请通过本机地址重新打开页面。');
      token = (await response.json()).token;
      $('connection').textContent = '本地服务已连接'; $('connection').className = 'ready';
      await Promise.all([loadModels(), poll()]);
    } catch (error) { $('connection').textContent = '连接失败'; notify(error.message, true); }
  }
  void init();
})();
`;
