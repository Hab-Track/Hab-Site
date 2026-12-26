export function createRng(seed) {
    let state = seed >>> 0;

    function next() {
        state = (state + 0x6D2B79F5) >>> 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }

    return {
        next,
        getState() {
            return state;
        },
        setState(value) {
            state = value >>> 0;
        },
        int(max) {
            return Math.floor(next() * max);
        }
    };
}
