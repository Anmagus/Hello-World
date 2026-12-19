async function request(path, options = {}) {
  let response;
  try {
    response = await fetch(path, {
      ...options,
      headers: {
        Accept: 'application/json',
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...options.headers,
      },
    });
  } catch {
    throw new Error('The list could not reach the server.');
  }

  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      throw new Error('The server sent an unexpected response.');
    }
  }
  if (!response.ok) throw new Error(data?.error || 'That did not save.');
  return data;
}

export const listPlans = () => request('/api/plans');
export const getPlan = (slug) => request(`/api/plans/${encodeURIComponent(slug)}`);
export const createPlan = (body) => request('/api/plans', { method: 'POST', body: JSON.stringify(body) });
export const updatePlan = (slug, body) => request(`/api/plans/${encodeURIComponent(slug)}`, { method: 'PUT', body: JSON.stringify(body) });
export const deletePlan = (slug) => request(`/api/plans/${encodeURIComponent(slug)}`, { method: 'DELETE' });
export const importPlan = (text, replaceSlug) => request('/api/plans/import', {
  method: 'POST',
  body: JSON.stringify({ text, replaceSlug: replaceSlug || undefined }),
});
export const setCheck = (slug, participant, itemId, checked) => request(`/api/plans/${encodeURIComponent(slug)}/checks`, {
  method: 'PATCH',
  body: JSON.stringify({ participant, itemId, checked }),
});
export const resetChecks = (slug, participant) => request(`/api/plans/${encodeURIComponent(slug)}/reset`, {
  method: 'POST',
  body: JSON.stringify({ participant }),
});
