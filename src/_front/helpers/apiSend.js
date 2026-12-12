/**
 * Sends a change to the HushHawk API and throws when the server did not accept it, with the server's own reason.
 * Use it for every save or delete, so a page never reports success for something that was not stored.
 */
export async function apiSend(url, method = 'POST', body) {
    let response;
    try {
        response = await fetch(url, {
            method,
            ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
        });
    } catch {
        throw new Error('The server could not be reached. Check your connection and try again.');
    }
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.details || data.error || `The server answered ${response.status}.`);
    return data;
}
