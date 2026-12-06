const $ = (id) => document.getElementById(id);
let settings = {};

for (const [id, p] of Object.entries(PROVIDERS)) $('provider').add(new Option(p.label, id));

function renderFields() {
  const id = $('provider').value;
  $('fields').innerHTML = '';
  if (!id) return;
  const cfg = settings[id] || {};
  for (const f of PROVIDERS[id].fields) {
    const label = document.createElement('label');
    label.textContent = f.label;
    const input = document.createElement('input');
    input.type = f.type;
    input.placeholder = f.placeholder;
    input.dataset.key = f.key;
    input.value = cfg[f.key] ?? f.default ?? '';
    label.append(input);
    $('fields').append(label);
  }
}

function collect() {
  const id = $('provider').value;
  const s = { ...settings, provider: id };
  if (id) {
    s[id] = {};
    $('fields').querySelectorAll('input').forEach((i) => (s[id][i.dataset.key] = i.value.trim()));
  }
  return s;
}

$('provider').onchange = renderFields;

$('save').onclick = async () => {
  settings = collect();
  await chrome.storage.local.set({ settings });
  $('status').textContent = 'Saved.';
};

$('test').onclick = async () => {
  await $('save').onclick();
  $('status').textContent = 'Testing…';
  const res = await chrome.runtime.sendMessage({ type: 'test-llm' });
  $('status').textContent = res.ok ? 'Connection OK ✓' : 'Failed: ' + res.error;
};

chrome.storage.local.get('settings').then(({ settings: s }) => {
  settings = s || {};
  $('provider').value = settings.provider || '';
  renderFields();
});
