// Speak instead of typing: the browser's own speech recognition (Chrome, Edge and Safari) turns speech into text.
// Nothing is recorded or sent anywhere by this helper; the browser handles the microphone and asks for permission itself.
export function voiceSupported() {
    return typeof window !== 'undefined' && Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
}

/**
 * Start listening. onText(text, final) is called as words arrive; onEnd(error) when listening stops.
 * Returns a stop() function. Language defaults to US English.
 */
export function startDictation({ onText, onEnd, lang = 'en-US' } = {}) {
    if (!voiceSupported()) {
        onEnd?.('Voice input is not available in this browser. Use Chrome, Edge or Safari.');
        return () => {};
    }
    const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
    const rec = new Rec();
    rec.lang = lang;
    rec.interimResults = true;
    rec.continuous = false;
    let error = null;
    rec.onresult = e => {
        let text = '';
        let final = false;
        for (let i = 0; i < e.results.length; i++) {
            text += e.results[i][0].transcript;
            if (e.results[i].isFinal) final = true;
        }
        onText?.(text.trim(), final);
    };
    rec.onerror = e => {
        error = e.error === 'not-allowed' || e.error === 'service-not-allowed'
            ? 'Microphone access was blocked. Allow the microphone for this site in the browser, then try again.'
            : e.error === 'no-speech' ? 'No speech was heard. Tap the microphone and try again.' : 'Voice input stopped: ' + e.error;
    };
    rec.onend = () => onEnd?.(error);
    try { rec.start(); } catch (e) { onEnd?.('Voice input could not start: ' + e.message); }
    return () => { try { rec.stop(); } catch (e) { /* already stopped */ } };
}
