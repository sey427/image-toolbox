import './style.css';
import { tools } from '@/tools/registry';
import type { Tool, ToolOpts, ToolOption, ToolResult } from '@/tools/types';
import { formatSize, matchesTool } from '@/lib/files';
import { downloadBlob, downloadZip } from '@/lib/download';

interface State {
  tool: Tool;
  files: File[];
  opts: ToolOpts;
  results: ToolResult[];
  warnings: string[];
  notice: string;
  error: string;
  busy: boolean;
  progress: { done: number; total: number };
}

const root = document.getElementById('app')!;
const previews = new Map<File, string>();

const defaultsOf = (tool: Tool): ToolOpts =>
  Object.fromEntries((tool.options ?? []).map((o) => [o.id, o.default]));

const state: State = {
  tool: tools[0],
  files: [],
  opts: defaultsOf(tools[0]),
  results: [],
  warnings: [],
  notice: '',
  error: '',
  busy: false,
  progress: { done: 0, total: 0 },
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
}

function resetOutput() {
  state.results = [];
  state.warnings = [];
  state.error = '';
}

function selectTool(tool: Tool) {
  if (state.busy) return;
  state.files.forEach(dropPreview);
  Object.assign(state, { tool, files: [], opts: defaultsOf(tool), notice: '' });
  resetOutput();
  render();
}

function addFiles(list: FileList | File[]) {
  if (state.busy) return;
  const incoming = Array.from(list);
  const ok = incoming.filter((f) => matchesTool(state.tool, f));
  const skipped = incoming.length - ok.length;
  state.files.push(...ok);
  state.notice = skipped ? `이 도구에서 쓸 수 없는 파일 ${skipped}개는 제외했어요.` : '';
  resetOutput();
  render();
}

function removeFile(i: number) {
  dropPreview(state.files[i]);
  state.files.splice(i, 1);
  resetOutput();
  render();
}

function moveFile(i: number, delta: number) {
  const j = i + delta;
  if (j < 0 || j >= state.files.length) return;
  [state.files[i], state.files[j]] = [state.files[j], state.files[i]];
  resetOutput();
  render();
}

function sortByName() {
  state.files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  resetOutput();
  render();
}

function clearFiles() {
  state.files.forEach(dropPreview);
  state.files = [];
  state.notice = '';
  resetOutput();
  render();
}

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
    });
  } catch (e) {
    state.error = e instanceof Error ? e.message : String(e);
  } finally {
    state.busy = false;
    render();
  }
}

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
  } else {
    const n = h('input', { type: 'number', value: String(state.opts[o.id]), disabled: state.busy });
    if (o.min !== undefined) n.min = String(o.min);
    if (o.max !== undefined) n.max = String(o.max);
    if (o.step !== undefined) n.step = String(o.step);
    n.oninput = () => {
      state.opts[o.id] = n.valueAsNumber;
    };
    input = n;
  }
  return h('label', { className: 'field' }, h('span', { textContent: o.label }), input);
}

function fileRow(file: File, i: number): HTMLElement {
  const url = previewUrl(file);
  const ordered = state.tool.ordered;
  return h(
    'li',
    { className: 'file' },
    url ? h('img', { src: url, alt: '', className: 'thumb' }) : h('div', { className: 'thumb empty' }),
    h(
      'div',
      { className: 'file-info' },
      h('div', { className: 'file-name', textContent: file.name, title: file.name }),
      h('div', { className: 'file-size', textContent: formatSize(file.size) }),
    ),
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
}

function render() {
  const { tool, files, busy, results } = state;
  const date = new Date().toISOString().slice(0, 10);

  const input = h('input', {
    type: 'file',
    multiple: true,
    hidden: true,
    accept: [...tool.accept.exts.map((e) => '.' + e), ...tool.accept.mimes].join(','),
  });
  input.onchange = () => {
    if (input.files) addFiles(input.files);
  };

  const dropzone = h('button', {
    className: 'dropzone',
    disabled: busy,
    onclick: () => input.click(),
  }, h('strong', { textContent: '파일을 끌어다 놓거나 눌러서 선택' }),
     h('span', { textContent: `지원 형식: ${tool.accept.exts.map((e) => '.' + e).join(', ')}` }));

  const visibleOptions = (tool.options ?? []).filter((o) => !o.visibleWhen || o.visibleWhen(state.opts));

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

    files.length > 0 &&
      h(
        'section',
        { className: 'section' },
        h(
          'div',
          { className: 'row' },
          h('h3', { textContent: `파일 ${files.length}개` }),
          h('span', { className: 'spacer' }),
          tool.ordered && h('button', { className: 'link', textContent: '이름순 정렬', disabled: busy, onclick: sortByName }),
          h('button', { className: 'link', textContent: '모두 지우기', disabled: busy, onclick: clearFiles }),
        ),
        h('ul', { className: 'files' }, ...files.map(fileRow)),
      ),

    visibleOptions.length > 0 && h('section', { className: 'section options' }, ...visibleOptions.map(optionField)),

    files.length > 0 &&
      h(
        'div',
        { className: 'actions' },
        h('button', {
          className: 'primary',
          disabled: busy,
          textContent: busy
            ? `처리 중… ${state.progress.done}/${state.progress.total}`
            : tool.id === 'jpg-to-pdf' ? 'PDF 만들기' : '변환하기',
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
          h('h3', { textContent: '완료' }),
          h('span', { className: 'spacer' }),
          results.length > 1 &&
            h('button', {
              className: 'primary small',
              textContent: 'ZIP으로 모두 받기',
              onclick: () => downloadZip(results, `${tool.id}-${date}.zip`),
            }),
        ),
        h(
          'ul',
          { className: 'files' },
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
              h('button', { className: 'primary small', textContent: '저장', onclick: () => downloadBlob(r.blob, r.name) }),
            ),
          ),
        ),
      ),
  );

  root.replaceChildren(h('div', { className: 'layout' }, nav, main));
}

// 창 어디에 놓아도 파일 추가 (브라우저가 파일을 열어버리는 것도 방지)
window.addEventListener('dragover', (e) => {
  e.preventDefault();
  document.body.classList.add('dragging');
});
window.addEventListener('dragleave', (e) => {
  if (!e.relatedTarget) document.body.classList.remove('dragging');
});
window.addEventListener('drop', (e) => {
  e.preventDefault();
  document.body.classList.remove('dragging');
  if (e.dataTransfer?.files.length) addFiles(e.dataTransfer.files);
});

render();
