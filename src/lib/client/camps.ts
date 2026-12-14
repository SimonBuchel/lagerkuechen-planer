/**
 * Talking to the camp endpoints from the browser.
 *
 * Every call returns a result rather than throwing. Saving a camp is
 * something a leader does with a half-planned week in front of them, and an
 * unhandled rejection in that moment loses the evening's work. The callers
 * here show a message and leave the page as it was.
 */

import type { CampSummary, SavedCamp } from '$lib/server/camps';

export type { CampSummary, SavedCamp };

export type ApiResult<T> = { ok: true; value: T } | { ok: false; error: string; status: number };

/** The message the server sent, or one derived from the status. */
async function readError(response: Response): Promise<string> {
	try {
		const body = await response.json();
		if (body && typeof body.error === 'string') return body.error;
	} catch {
		// A proxy or a crash can answer with HTML; fall through to the status.
	}
	if (response.status === 401) return 'Bitte zuerst anmelden.';
	if (response.status === 413) return 'Das Lager ist zu gross zum Speichern.';
	return `Speichern fehlgeschlagen (${response.status}).`;
}

async function request<T>(url: string, init?: RequestInit): Promise<ApiResult<T>> {
	let response: Response;
	try {
		response = await fetch(url, {
			...init,
			headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) }
		});
	} catch {
		// Offline, or the camp kitchen's mobile signal.
		return { ok: false, error: 'Keine Verbindung. Dein Lager bleibt im Browser.', status: 0 };
	}
	if (!response.ok) {
		return { ok: false, error: await readError(response), status: response.status };
	}
	return { ok: true, value: (await response.json()) as T };
}

/** What a save sends: the camp's metadata plus its whole state. */
export interface CampPayload {
	name: string;
	place: string | null;
	startDate: string;
	endDate: string;
	state: unknown;
}

export function listCamps(): Promise<ApiResult<{ camps: CampSummary[] }>> {
	return request('/api/camps');
}

export function loadCamp(id: string): Promise<ApiResult<{ camp: SavedCamp }>> {
	return request(`/api/camps/${encodeURIComponent(id)}`);
}

export function createCamp(payload: CampPayload): Promise<ApiResult<{ camp: CampSummary }>> {
	return request('/api/camps', { method: 'POST', body: JSON.stringify(payload) });
}

export function updateCamp(
	id: string,
	payload: CampPayload
): Promise<ApiResult<{ camp: CampSummary }>> {
	return request(`/api/camps/${encodeURIComponent(id)}`, {
		method: 'PUT',
		body: JSON.stringify(payload)
	});
}

export function deleteCamp(id: string): Promise<ApiResult<{ deleted: boolean }>> {
	return request(`/api/camps/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

/** Changes only the name and place, leaving the saved state alone. */
export function renameCamp(
	id: string,
	label: { name: string; place: string | null }
): Promise<ApiResult<{ camp: CampSummary }>> {
	return request(`/api/camps/${encodeURIComponent(id)}`, {
		method: 'PATCH',
		body: JSON.stringify(label)
	});
}
