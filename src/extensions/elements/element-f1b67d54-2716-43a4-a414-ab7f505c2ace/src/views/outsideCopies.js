/** One sentence on the outside copies a deleted appointment took with it (Zoom, Meet, Webex, Google, Outlook, Zoho), from DELETE /calendar/events/:id. */
export function outsideCopiesNote(r) {
    const list = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
    const gone = (r && r.removedFrom) || [], left = ((r && r.notRemoved) || []).map(f => f.app);
    let s = '';
    if (gone.length) s += ' Also removed from ' + list(gone) + '.';
    if (left.length) s += ' Could not remove it from ' + list(left) + ': delete it there by hand.';
    return s;
}
