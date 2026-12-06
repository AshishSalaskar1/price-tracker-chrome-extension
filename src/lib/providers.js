// Provider registry. The options page renders its form from `fields`; `chat` does the call.
const PROVIDERS = {
  azure: {
    label: 'Azure AI Foundry (Azure OpenAI)',
    fields: [
      { key: 'endpoint', label: 'Endpoint', placeholder: 'https://my-resource.openai.azure.com/openai/v1', type: 'text' },
      { key: 'deployment', label: 'Deployment name', placeholder: 'gpt-5.4-mini', type: 'text' },
      { key: 'apiKey', label: 'API key', placeholder: '', type: 'password' },
      { key: 'apiVersion', label: 'API version ("v1" recommended)', placeholder: 'v1', type: 'text', default: 'v1' },
    ],
    async chat(cfg, system, user) {
      const raw = cfg.endpoint.trim().replace(/\/+$/, '');
      const base = new URL(raw).origin;
      const v1Url = /\/openai\/v1$/.test(raw) ? raw : `${base}/openai/v1`;
      const ver = /\/openai\/v1$/.test(raw) ? 'v1' : cfg.apiVersion || 'v1';
      const body = {
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        response_format: { type: 'json_object' },
        max_completion_tokens: 4096,
      };
      let url;
      if (ver === 'v1') {
        url = `${v1Url}/chat/completions`;
        body.model = cfg.deployment;
      } else {
        url = `${base}/openai/deployments/${encodeURIComponent(cfg.deployment)}/chat/completions?api-version=${ver}`;
      }

      let lastErr;
      for (let attempt = 0; attempt < 3; attempt++) {
        if (attempt > 0) await new Promise((r) => setTimeout(r, attempt * 1500));
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'api-key': cfg.apiKey },
          body: JSON.stringify(body),
        });
        if (res.status === 429 || res.status >= 500) {
          lastErr = new Error(`${res.status}: ${(await res.text()).slice(0, 300)}`);
          continue;
        }
        if (!res.ok) throw new Error(`${res.status}: ${(await res.text()).slice(0, 300)}`);
        const data = await res.json();
        const rawContent = (data.choices?.[0]?.message?.content || '').trim();
        const cleaned = rawContent.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
        return JSON.parse(cleaned);
      }
      throw lastErr;
    },
  },
};
