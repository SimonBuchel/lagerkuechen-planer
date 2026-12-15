/**
 * Talking to the camp endpoints from the browser.
 *
 * Every call returns a result rather than throwing. Saving a camp is
 * something a leader does with a half-planned week in front of them, and an
 * unhandled rejection in that moment loses the evening's work. The callers
 * here show a message and leave the page as it was.
 */

import type { CampInvitation, CampMember, CampSummary, SavedCamp } from '$lib/server/camps';
import type { CampRole } from '$lib/camps/roles';

export type { CampInvitation, CampMember, CampRole, CampSummary, SavedCamp };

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

/** Everybody who may plan this camp: the owner first, then the members. */
export function listMembers(
	campId: string
): Promise<ApiResult<{ members: CampMember[]; invitations: CampInvitation[] }>> {
	return request(`/api/camps/${encodeURIComponent(campId)}/members`);
}

/** Adds an existing account by the address it signed up with. Owner only. */
/**
 * Brings somebody onto the camp.
 *
 * Two outcomes, because there are two situations: an address that already
 * has an account joins at once, one that does not gets an invitation and a
 * link. The caller tells them apart by which field came back.
 */
export function addMember(
	campId: string,
	email: string,
	role: CampRole = 'kueche'
): Promise<
	ApiResult<{
		member?: CampMember;
		invitation?: CampInvitation;
		link?: string;
		mailed?: boolean;
	}>
> {
	return request(`/api/camps/${encodeURIComponent(campId)}/members`, {
		method: 'POST',
		body: JSON.stringify({ email, role })
	});
}

/** Takes back an invitation that has not been accepted. */
export function withdrawInvitation(
	campId: string,
	invitationId: string
): Promise<ApiResult<{ removed: boolean }>> {
	return request(
		`/api/camps/${encodeURIComponent(campId)}/invitations/${encodeURIComponent(invitationId)}`,
		{ method: 'DELETE' }
	);
}

/** Changes what somebody may do on the camp. */
export function setMemberRole(
	campId: string,
	memberId: string,
	role: CampRole
): Promise<ApiResult<{ role: CampRole }>> {
	return request(
		`/api/camps/${encodeURIComponent(campId)}/members/${encodeURIComponent(memberId)}`,
		{ method: 'PATCH', body: JSON.stringify({ role }) }
	);
}

/** Removes somebody — the owner removes anybody, anybody removes themselves. */
export function removeMember(
	campId: string,
	memberId: string
): Promise<ApiResult<{ removed: boolean }>> {
	return request(
		`/api/camps/${encodeURIComponent(campId)}/members/${encodeURIComponent(memberId)}`,
		{ method: 'DELETE' }
	);
}
