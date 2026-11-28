import './style.css';
import { tools } from '@/tools/registry';
import type { Tool, ToolOpts, ToolOption, ToolResult } from '@/tools/types';
import { formatSize, matchesTool } from '@/lib/files';
import { downloadZip } from '@/lib/download';
import { saveFile, saveToFolder } from '@/lib/save';
import { computeLayout, MM } from '@/lib/layout';
import { loadPdfThumbs, type PdfPageThumb } from '@/lib/pdfThumbs';

interface State {
  tool: Tool;
  files: File[];
  opts: ToolOpts;
  results: ToolResult[];
  warnings: string[];
  notice: string;
  status: string;
  error: string;
  busy: boolean;
  progress: { done: number; total: number };
  selected: File | null; // 마지막으로 클릭·이동한 파일 (목록에서 강조 표시)
}

const root = document.getElementById('app')!;
const previews = new Map<File, string>();
let dragIndex: number | null = null;
const rotations = new Map<File, number>(); // 파일별 사용자 회전 (시계 방향 0/90/180/270)
const dims = new Map<File, { w: number; h: number }>(); // 파일별 이미지 크기 (미리보기용)

interface PdfFileInfo {
  total: number;
  pages: (PdfPageThumb | undefined)[]; // 아직 만들어지지 않은 썸네일은 undefined
  done: boolean;
  error?: string;
}
const pdfInfo = new Map<File, PdfFileInfo>(); // PDF 파일별 페이지 썸네일
const pageRot = new Map<File, number[]>(); // PDF 파일별·페이지별 사용자 회전 (시계 방향 0/90/180/270)
let renderTimer: number | undefined;
let previewEl: HTMLElement | null = null;

const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));
const defaultsOf = (tool: Tool): ToolOpts =>
  Object.fromEntries((tool.options ?? []).map((o) => [o.id, o.default]));

const state: State = {
  tool: tools[0],
  files: [],
  opts: defaultsOf(tools[0]),
  results: [],
  warnings: [],
  notice: '',
  status: '',
  error: '',
  busy: false,
  progress: { done: 0, total: 0 },
  selected: null,
};

function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Record<string, unknown> = {},
  ...kids: (Node | string | null | false | undefined)[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  Object.assign(el, props);
  for (const k of kids) if (k) el.append(k);
  return el;
}

/* ---------- 파일 목록 관리 ---------- */

function previewUrl(file: File): string | null {
  if (file.type !== 'image/jpeg' && file.type !== 'image/png') return null;
  let url = previews.get(file);
  if (!url) previews.set(file, (url = URL.createObjectURL(file)));
  return url;
}

function dropPreview(file: File) {
  const url = previews.get(file);
  if (url) URL.revokeObjectURL(url);
  previews.delete(file);
  rotations.delete(file);
  dims.delete(file);
  pdfInfo.get(file)?.pages.forEach((p) => p && URL.revokeObjectURL(p.url));
  pdfInfo.delete(file);
  pageRot.delete(file);
}

function resetOutput() {
  state.results = [];
  state.warnings = [];
  state.error = '';
  state.status = '';
}

function selectTool(tool: Tool) {
  if (state.busy) return;
  state.files.forEach(dropPreview);
  Object.assign(state, { tool, files: [], opts: defaultsOf(tool), notice: '', selected: null });
  resetOutput();
  render();
}

function addFiles(list: FileList | File[]) {
  if (state.busy) return;
  const incoming = Array.from(list);
  const ok = incoming.filter((f) => matchesTool(state.tool, f));
  const skipped = incoming.length - ok.length;
  state.files.push(...ok);
  if (state.tool.pagePreview) ok.forEach(loadDims);
  if (state.tool.pdfPages) ok.forEach(startPdfLoad);
  state.notice = skipped ? `이 도구에서 쓸 수 없는 파일 ${skipped}개는 제외했어요.` : '';
  resetOutput();
  render();
}

function removeFile(i: number) {
  const [removed] = state.files.splice(i, 1);
  dropPreview(removed);
  if (state.selected === removed) state.selected = null;
  resetOutput();
  render();
}

function revealSelected() {
  root.querySelector('.file.selected')?.scrollIntoView({ block: 'nearest' });
}

/** from 위치의 파일을 to 위치(삽입 지점, 0~길이)로 옮긴다 */
function reorder(from: number, to: number) {
  dragIndex = null;
  if (to > from) to -= 1;
  if (to === from) {
    clearDropMarks();
    return;
  }
  const [moved] = state.files.splice(from, 1);
  state.files.splice(to, 0, moved);
  state.selected = moved;
  resetOutput();
  render();
  revealSelected();
}

function moveFile(i: number, delta: number) {
  const j = i + delta;
  if (j < 0 || j >= state.files.length) return;
  reorder(i, delta > 0 ? j + 1 : j);
}

function sortByName() {
  state.files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  resetOutput();
  render();
}

function clearFiles() {
  state.files.forEach(dropPreview);
  state.files = [];
  state.selected = null;
  state.notice = '';
  resetOutput();
  render();
}

/* ---------- 드래그로 순서 변경 ---------- */

function clearDropMarks() {
  root
    .querySelectorAll('.drop-before, .drop-after, .row-dragging')
    .forEach((el) => el.classList.remove('drop-before', 'drop-after', 'row-dragging'));
}

function markSelected(row: HTMLElement, file: File) {
  state.selected = file;
  root.querySelectorAll('.file.selected').forEach((el) => el.classList.remove('selected'));
  row.classList.add('selected');
}

/** 행의 위쪽 절반이면 i, 아래쪽 절반이면 i+1 (놓일 삽입 위치) */
function insertionIndex(row: HTMLElement, e: DragEvent, i: number) {
  const r = row.getBoundingClientRect();
  return e.clientY > r.top + r.height / 2 ? i + 1 : i;
}

/* ---------- 회전 / 페이지 미리보기 ---------- */

function thumbOf(file: File, url: string | null): HTMLElement {
  if (!url) return h('div', { className: 'thumb empty' });
  const img = h('img', { src: url, alt: '', className: 'thumb', draggable: false });
  const rot = rotations.get(file) ?? 0;
  if (rot) img.style.transform = `rotate(${rot}deg)`;
  return img;
}

function loadDims(file: File) {
  const url = previewUrl(file);
  if (!url || dims.has(file)) return;
  const img = new Image();
  img.onload = () => {
    dims.set(file, { w: img.naturalWidth, h: img.naturalHeight }); // EXIF 회전이 반영된 크기
    refreshPreview();
  };
  img.src = url;
}

function rotate(file: File, delta: number) {
  rotations.set(file, (((rotations.get(file) ?? 0) + delta) % 360 + 360) % 360);
  state.selected = file;
  resetOutput();
  render();
}

/** 모든 이미지를 한꺼번에 90° 회전 (이미 개별로 돌려 둔 각도에 더해진다) */
function rotateAll(delta: number) {
  for (const file of state.files) {
    rotations.set(file, (((rotations.get(file) ?? 0) + delta) % 360 + 360) % 360);
  }
  resetOutput();
  render();
}

function refreshPreview() {
  if (!previewEl || !previewEl.isConnected) return;
  const next = buildPreview();
  previewEl.replaceWith(next);
  previewEl = next;
}

/** 선택한(없으면 첫 번째) 이미지가 PDF 페이지에 실제로 놓이는 모양을 보여준다 */
function buildPreview(): HTMLElement {
  const file = state.selected && state.files.includes(state.selected) ? state.selected : state.files[0];
  const rot = rotations.get(file) ?? 0;
  const d = dims.get(file);
  const url = previewUrl(file);
  const stage = h('div', { className: 'preview-stage' });

  if (!d || !url) {
    stage.append(h('span', { className: 'hint', textContent: url ? '불러오는 중…' : '미리보기를 만들 수 없어요' }));
  } else {
    const L = computeLayout(d.w, d.h, rot, state.opts);
    const sc = Math.min(300 / L.pageW, 260 / L.pageH);
    const pw = L.pageW * sc;
    const ph = L.pageH * sc;
    const page = h('div', { className: 'preview-page' });
    page.style.width = `${pw}px`;
    page.style.height = `${ph}px`;
    if (state.opts.pageSize === 'a4') {
      const guide = h('div', { className: 'preview-margin' });
      guide.style.inset = `${Math.min(Math.max(Number(state.opts.margin) || 0, 0), 50) * MM * sc}px`;
      page.append(guide);
    }
    const img = h('img', { src: url, alt: '', draggable: false, className: 'preview-img' });
    Object.assign(img.style, {
      width: `${L.w * sc}px`,
      height: `${L.h * sc}px`,
      left: `${pw / 2 - (L.w * sc) / 2}px`,
      top: `${ph / 2 - (L.h * sc) / 2}px`,
      transform: `rotate(${rot}deg)`,
    });
    page.append(img);
    stage.append(page);
  }

  return h(
    'section',
    { className: 'section preview' },
    h('div', {
      className: 'preview-caption',
      textContent: `미리보기 ${state.files.indexOf(file) + 1}/${state.files.length} · ${file.name}${rot ? ` · ${rot}° 회전` : ''} — 이 모양 그대로 PDF에 저장돼요`,
    }),
    stage,
    h(
      'div',
      { className: 'preview-controls' },
      h('button', { className: 'secondary', textContent: '↺ 왼쪽 90°', disabled: state.busy, onclick: () => rotate(file, -90) }),
      h('button', { className: 'secondary', textContent: '↻ 오른쪽 90°', disabled: state.busy, onclick: () => rotate(file, 90) }),
      h('span', { className: 'spacer' }),
      h('button', { className: 'link', textContent: '모두 ↺ 왼쪽 90°', disabled: state.busy, onclick: () => rotateAll(-90) }),
      h('button', { className: 'link', textContent: '모두 ↻ 오른쪽 90°', disabled: state.busy, onclick: () => rotateAll(90) }),
    ),
  );
}

/* ---------- PDF 페이지 미리보기 / 페이지별 회전 ---------- */

const PAGE_BOX = 150; // 썸네일 칸 크기(px)
const turn = (deg: number, delta: number) => (((deg + delta) % 360) + 360) % 360;

/** 썸네일 로딩 중에는 화면 갱신을 모아서 처리 (페이지가 많아도 버벅이지 않게) */
function queueRender() {
  if (renderTimer !== undefined) return;
  renderTimer = window.setTimeout(() => {
    renderTimer = undefined;
    render();
  }, 150);
}

function startPdfLoad(file: File) {
  const info: PdfFileInfo = { total: 0, pages: [], done: false };
  pdfInfo.set(file, info);
  loadPdfThumbs(file, {
    isCancelled: () => !state.files.includes(file),
    onOpen: (total) => {
      info.total = total;
      info.pages = new Array(total).fill(undefined);
      pageRot.set(file, new Array(total).fill(0));
      queueRender();
    },
    onPage: (index, page) => {
      info.pages[index] = page;
      queueRender();
    },
  })
    .catch((e) => {
      info.error = e instanceof Error && e.name === 'PasswordException' ? '암호가 걸린 PDF는 열 수 없어요' : errMsg(e);
    })
    .finally(() => {
      info.done = true;
      queueRender();
    });
}

/** targets의 모든 페이지(또는 only로 지정한 한 페이지)를 delta만큼 회전 */
function rotatePages(targets: File[], delta: number, only?: number) {
  for (const file of targets) {
    const arr = pageRot.get(file);
    if (!arr) continue;
    arr.forEach((deg, i) => {
      if (only === undefined || only === i) arr[i] = turn(deg, delta);
    });
  }
  resetOutput();
  render();
}

function resetPageRotations() {
  pageRot.forEach((arr) => arr.fill(0));
  resetOutput();
  render();
}

function pageThumb(info: PdfPageThumb | undefined, rot: number): HTMLElement {
  const box = h('div', { className: 'page-box' });
  if (!info) {
    box.append(h('span', { className: 'hint', textContent: '…' }));
    return box;
  }
  const sideways = rot % 180 !== 0;
  const vw = sideways ? info.h : info.w; // 회전 후 보이는 크기
  const vh = sideways ? info.w : info.h;
  const s = Math.min(PAGE_BOX / vw, PAGE_BOX / vh);
  const img = h('img', { src: info.url, alt: '', draggable: false, className: 'page-img' });
  Object.assign(img.style, {
    width: `${info.w * s}px`,
    height: `${info.h * s}px`,
    left: `${PAGE_BOX / 2 - (info.w * s) / 2}px`,
    top: `${PAGE_BOX / 2 - (info.h * s) / 2}px`,
    transform: `rotate(${rot}deg)`,
  });
  box.append(img);
  return box;
}

function pageCard(file: File, info: PdfFileInfo, index: number): HTMLElement {
  const rot = pageRot.get(file)?.[index] ?? 0;
  const page = info.pages[index];
  let orient = '';
  if (page) {
    const sideways = rot % 180 !== 0;
    orient = (sideways ? page.h : page.w) > (sideways ? page.w : page.h) ? ' · 가로' : ' · 세로';
  }
  return h(
    'div',
    { className: rot ? 'page-card rotated' : 'page-card' },
    pageThumb(page, rot),
    h('div', { className: 'page-meta', textContent: `${index + 1}쪽${orient}${rot ? ` · ${rot}° 회전` : ''}` }),
    h(
      'div',
      { className: 'page-actions' },
      h('button', { className: 'icon', textContent: '↺', title: '왼쪽으로 90° 회전', disabled: state.busy, onclick: () => rotatePages([file], -90, index) }),
      h('button', { className: 'icon', textContent: '↻', title: '오른쪽으로 90° 회전', disabled: state.busy, onclick: () => rotatePages([file], 90, index) }),
    ),
  );
}

function buildPdfPages(): HTMLElement {
  const controls = h(
    'div',
    { className: 'preview-controls' },
    h('button', { className: 'secondary', textContent: '모두 ↺ 왼쪽 90°', disabled: state.busy, onclick: () => rotatePages(state.files, -90) }),
    h('button', { className: 'secondary', textContent: '모두 ↻ 오른쪽 90°', disabled: state.busy, onclick: () => rotatePages(state.files, 90) }),
    h('button', { className: 'link', textContent: '회전 초기화', disabled: state.busy, onclick: resetPageRotations }),
    h('span', { className: 'spacer' }),
    h('button', { className: 'link', textContent: '모두 지우기', disabled: state.busy, onclick: clearFiles }),
  );

  const blocks = state.files.map((file) => {
    const info = pdfInfo.get(file);
    const ready = Boolean(info && !info.error && info.total > 0);
    const loaded = info ? info.pages.filter(Boolean).length : 0;
    const status = !info
      ? '불러오는 중…'
      : info.error
        ? ''
        : info.total === 0
          ? '불러오는 중…'
          : `${info.total}쪽${info.done ? '' : ` · 미리보기 만드는 중 ${loaded}/${info.total}`}`;

    return h(
      'div',
      { className: 'pdf-block' },
      h(
        'div',
        { className: 'row pdf-head' },
        h('h3', { className: 'pdf-name', textContent: file.name, title: file.name }),
        h('span', { className: 'hint', textContent: status }),
        h('span', { className: 'spacer' }),
        // ready && h('button', { className: 'link', textContent: '이 파일 ↺', disabled: state.busy, onclick: () => rotatePages([file], -90) }),
        // ready && h('button', { className: 'link', textContent: '이 파일 ↻', disabled: state.busy, onclick: () => rotatePages([file], 90) }),
        h('button', { className: 'icon', textContent: '✕', title: '삭제', disabled: state.busy, onclick: () => removeFile(state.files.indexOf(file)) }),
      ),
      info?.error
        ? h('p', { className: 'error', textContent: info.error })
        : ready && info
          ? h('div', { className: 'page-grid' }, ...Array.from({ length: info.total }, (_, i) => pageCard(file, info, i)))
          : null,
    );
  });

  return h('section', { className: 'section pdf-pages' }, controls, ...blocks);
}

/* ---------- 실행 / 저장 ---------- */

async function run() {
  const { tool, files, opts } = state;
  Object.assign(state, { busy: true, progress: { done: 0, total: files.length } });
  resetOutput();
  render();
  try {
    state.results = await tool.run(files, opts, {
      onProgress: (done, total) => {
        state.progress = { done, total };
        render();
      },
      warn: (msg) => state.warnings.push(msg),
      rotationOf: (f) => rotations.get(f) ?? 0,
      pageRotationOf: (f, i) => pageRot.get(f)?.[i] ?? 0,
    });
  } catch (e) {
    state.error = errMsg(e);
  } finally {
    state.busy = false;
    render();
  }
}

function setStatus(message: string) {
  state.status = message;
  render();
}

/** 저장 위치를 직접 고르는 "다른 이름으로 저장" (사용자 클릭 직후 호출해야 함) */
async function saveOne(r: ToolResult) {
  try {
    const res = await saveFile(r.blob, r.name);
    setStatus(res === 'saved' ? `저장했어요: ${r.name}` : '');
  } catch (e) {
    setStatus(`저장하지 못했어요: ${errMsg(e)}`);
  }
}

async function saveAllToFolder() {
  try {
    const res = await saveToFolder(state.results);
    if (res.status === 'unsupported') {
      await downloadZip(state.results, `${state.tool.id}-${new Date().toISOString().slice(0, 10)}.zip`);
      setStatus('이 브라우저는 폴더 저장을 지원하지 않아 ZIP으로 받았어요.');
    } else {
      setStatus(res.status === 'saved' ? `${res.count}개 파일을 폴더에 저장했어요. (같은 이름이 있으면 번호를 붙였어요)` : '');
    }
  } catch (e) {
    setStatus(`저장하지 못했어요: ${errMsg(e)} (다른 폴더를 선택해 보세요)`);
  }
}

/* ---------- 화면 조각 ---------- */

function optionField(o: ToolOption): HTMLElement {
  let input: HTMLElement;
  if (o.type === 'select') {
    const s = h('select', { disabled: state.busy });
    for (const c of o.choices ?? []) {
      s.append(h('option', { value: c.value, textContent: c.label, selected: c.value === state.opts[o.id] }));
    }
    s.onchange = () => {
      state.opts[o.id] = s.value;
      render();
    };
    input = s;
  } else if (o.type === 'checkbox') {
    const c = h('input', { type: 'checkbox', checked: Boolean(state.opts[o.id]), disabled: state.busy });
    c.onchange = () => {
      state.opts[o.id] = c.checked;
      render();
    };
    input = c;
  } else if (o.type === 'text') {
    const t = h('input', {
      type: 'text',
      value: String(state.opts[o.id] ?? ''),
      placeholder: o.placeholder ?? '',
      disabled: state.busy,
    });
    t.oninput = () => {
      state.opts[o.id] = t.value;
      refreshPreview();
    };
    input = t;
  } else {
    const n = h('input', { type: 'number', value: String(state.opts[o.id]), disabled: state.busy });
    if (o.min !== undefined) n.min = String(o.min);
    if (o.max !== undefined) n.max = String(o.max);
    if (o.step !== undefined) n.step = String(o.step);
    n.oninput = () => {
      state.opts[o.id] = n.valueAsNumber;
      refreshPreview();
    };
    input = n;
  }
  return h('label', { className: 'field' }, h('span', { textContent: o.label }), input);
}

function fileRow(file: File, i: number): HTMLElement {
  const url = previewUrl(file);
  const ordered = Boolean(state.tool.ordered);
  const sortable = ordered && !state.busy;

  const row = h(
    'li',
    {
      className: ['file', sortable ? 'sortable' : '', state.selected === file ? 'selected' : ''].filter(Boolean).join(' '),
      draggable: sortable,
    },
    ordered && h('span', { className: 'handle', textContent: '⋮⋮', title: '끌어서 순서 변경' }),
    ordered && h('span', { className: 'badge', textContent: String(i + 1), title: `${i + 1}번째` }),
    thumbOf(file, url),
    h(
      'div',
      { className: 'file-info' },
      h('div', { className: 'file-name', textContent: file.name, title: file.name }),
      h('div', { className: 'file-size', textContent: formatSize(file.size) + (rotations.get(file) ? ` · ${rotations.get(file)}° 회전` : '') }),
    ),
    state.tool.pagePreview &&
      h('button', { className: 'icon', textContent: '↺', title: '왼쪽으로 90° 회전', disabled: state.busy, onclick: () => rotate(file, -90) }),
    state.tool.pagePreview &&
      h('button', { className: 'icon', textContent: '↻', title: '오른쪽으로 90° 회전', disabled: state.busy, onclick: () => rotate(file, 90) }),
    ordered &&
      h('button', { className: 'icon', textContent: '↑', title: '위로', disabled: state.busy || i === 0, onclick: () => moveFile(i, -1) }),
    ordered &&
      h('button', {
        className: 'icon',
        textContent: '↓',
        title: '아래로',
        disabled: state.busy || i === state.files.length - 1,
        onclick: () => moveFile(i, 1),
      }),
    h('button', { className: 'icon', textContent: '✕', title: '삭제', disabled: state.busy, onclick: () => removeFile(i) }),
  );

  row.onclick = () => markSelected(row, file);

  if (sortable) {
    row.ondragstart = (e) => {
      dragIndex = i;
      markSelected(row, file);
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', String(i));
      }
      setTimeout(() => row.classList.add('row-dragging'), 0); // 끌리는 그림자에는 반영되지 않게 다음 틱에
    };
    row.ondragover = (e) => {
      if (dragIndex === null) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
      root.querySelectorAll('.drop-before, .drop-after').forEach((el) => el.classList.remove('drop-before', 'drop-after'));
      row.classList.add(insertionIndex(row, e, i) === i ? 'drop-before' : 'drop-after');
    };
    row.ondrop = (e) => {
      if (dragIndex === null) return;
      e.preventDefault();
      reorder(dragIndex, insertionIndex(row, e, i));
    };
    row.ondragend = () => {
      dragIndex = null;
      clearDropMarks();
    };
  }
  return row;
}

function render() {
  const { tool, files, busy, results } = state;

  const input = h('input', {
    type: 'file',
    multiple: true,
    hidden: true,
    accept: [...tool.accept.exts.map((e) => '.' + e), ...tool.accept.mimes].join(','),
  });
  input.onchange = () => {
    if (input.files) addFiles(input.files);
  };

  const dropzone = h(
    'button',
    { className: 'dropzone', disabled: busy, onclick: () => input.click() },
    h('strong', { textContent: '파일을 끌어다 놓거나 눌러서 선택' }),
    h('span', { textContent: `지원 형식: ${tool.accept.exts.map((e) => '.' + e).join(', ')}` }),
  );

  const visibleOptions = (tool.options ?? []).filter((o) => !o.visibleWhen || o.visibleWhen(state.opts));
  previewEl = tool.pagePreview && files.length > 0 ? buildPreview() : null;

  const nav = h(
    'nav',
    { className: 'nav' },
    h('h1', { textContent: 'Image Toolbox' }),
    ...tools.map((t) =>
      h('button', {
        className: t.id === tool.id ? 'nav-item active' : 'nav-item',
        textContent: t.name,
        disabled: busy,
        onclick: () => selectTool(t),
      }),
    ),
    h('p', { className: 'privacy', textContent: '파일은 서버로 전송되지 않고 이 브라우저 안에서만 처리돼요.' }),
  );

  const main = h(
    'main',
    { className: 'main' },
    h('h2', { textContent: tool.name }),
    h('p', { className: 'desc', textContent: tool.description }),
    input,
    dropzone,
    state.notice && h('p', { className: 'notice', textContent: state.notice }),

    tool.pdfPages && files.length > 0 && buildPdfPages(),

    files.length > 0 &&
      !tool.pdfPages &&
      h(
        'section',
        { className: 'section' },
        h(
          'div',
          { className: 'row' },
          h('h3', { textContent: `파일 ${files.length}개` }),
          tool.ordered && files.length > 1 && h('span', { className: 'hint', textContent: '끌어서 순서를 바꿀 수 있어요' }),
          h('span', { className: 'spacer' }),
          tool.ordered && h('button', { className: 'link', textContent: '이름순 정렬', disabled: busy, onclick: sortByName }),
          h('button', { className: 'link', textContent: '모두 지우기', disabled: busy, onclick: clearFiles }),
        ),
        h('ul', { className: 'files' }, ...files.map(fileRow)),
      ),

    previewEl,
    visibleOptions.length > 0 && h('section', { className: 'section options' }, ...visibleOptions.map(optionField)),

    files.length > 0 &&
      h(
        'div',
        { className: 'actions' },
        h('button', {
          className: 'primary',
          disabled: busy,
          textContent: busy ? `처리 중… ${state.progress.done}/${state.progress.total}` : (tool.runLabel ?? '실행'),
          onclick: run,
        }),
        busy && h('progress', { value: state.progress.done, max: state.progress.total || 1 }),
      ),

    state.error && h('p', { className: 'error', textContent: state.error }),
    state.warnings.length > 0 && h('ul', { className: 'warnings' }, ...state.warnings.map((w) => h('li', { textContent: w }))),

    results.length > 0 &&
      h(
        'section',
        { className: 'section' },
        h(
          'div',
          { className: 'row' },
          h('h3', { textContent: `완료 (${results.length}개)` }),
          h('span', { className: 'spacer' }),
          results.length > 1 && h('button', { className: 'primary small', textContent: '폴더에 모두 저장', onclick: saveAllToFolder }),
          results.length > 1 &&
            h('button', {
              className: 'secondary small',
              textContent: 'ZIP',
              onclick: () => downloadZip(results, `${tool.id}-${new Date().toISOString().slice(0, 10)}.zip`),
            }),
        ),
        state.status && h('p', { className: 'notice', textContent: state.status }),
        h(
          'ul',
          { className: 'files results' },
          ...results.map((r) =>
            h(
              'li',
              { className: 'file' },
              h(
                'div',
                { className: 'file-info' },
                h('div', { className: 'file-name', textContent: r.name, title: r.name }),
                h('div', { className: 'file-size', textContent: formatSize(r.blob.size) }),
              ),
              h('button', { className: 'primary small', textContent: '저장…', title: '저장 위치 선택', onclick: () => saveOne(r) }),
            ),
          ),
        ),
      ),
  );

  root.replaceChildren(h('div', { className: 'layout' }, nav, main));
}

/* ---------- 창 어디에 놓아도 파일 추가 (앱 내부 순서 변경 드래그는 제외) ---------- */

const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files');

window.addEventListener('dragover', (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  document.body.classList.add('dragging');
});
window.addEventListener('dragleave', (e) => {
  if (!e.relatedTarget) document.body.classList.remove('dragging');
});
window.addEventListener('drop', (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  document.body.classList.remove('dragging');
  if (e.dataTransfer?.files.length) addFiles(e.dataTransfer.files);
});

render();
