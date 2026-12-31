// ---------- Einstellungen ----------
const TIME_ZONES = {
    Germany: 'Europe/Berlin',
    Austria: 'Europe/Vienna',
    Switzerland: 'Europe/Zurich',
    Turkey: 'Europe/Istanbul'
};

const PRAYERS = [
    { key: 'Fajr', name: 'Fajr', turkish: 'İmsak' },
    { key: 'Sunrise', name: 'Sonnenaufgang', turkish: 'Güneş', short: 'Sonne', isPrayer: false },
    { key: 'Dhuhr', name: 'Dhuhr', turkish: 'Öğle' },
    { key: 'Asr', name: 'Asr', turkish: 'İkindi' },
    { key: 'Maghrib', name: 'Maghrib', turkish: 'Akşam' },
    { key: 'Isha', name: 'Isha', turkish: 'Yatsı' }
];

const HIJRI_MONTHS = [
    'Muharram', 'Safar', 'Rabi al-awwal', 'Rabi ath-thani', 'Dschumada al-ula',
    'Dschumada ath-thaniya', 'Radschab', 'Schaban', 'Ramadan', 'Schawwal',
    'Dhu l-Qada', 'Dhu l-Hiddscha'
];

const STORAGE_KEY = 'gebetszeiten-suche';
const DAY = 24 * 60;

// ---------- Elemente ----------
const $ = (id) => document.getElementById(id);
const statusBox = $('status');
let current = null;
let requestId = 0;

// ---------- Hilfsfunktionen ----------
function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
}

function setStatus(text, isError = false) {
    statusBox.textContent = text;
    statusBox.classList.toggle('error', isError);
}

function cleanTime(value) {
    return value.slice(0, 5);
}

function toMinutes(value) {
    const [hours, minutes] = cleanTime(value).split(':').map(Number);
    return hours * 60 + minutes;
}

function nowIn(timeZone) {
    const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone,
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
        hour: 'numeric',
        minute: 'numeric',
        hourCycle: 'h23'
    }).formatToParts(new Date());
    const get = (type) => Number(parts.find((part) => part.type === type).value);
    return {
        year: get('year'),
        month: get('month'),
        day: get('day'),
        minutes: get('hour') * 60 + get('minute')
    };
}

// ---------- Daten laden ----------
async function fetchMonth(search, year, month) {
    const params = new URLSearchParams({
        city: search.city,
        country: search.country,
        method: search.method
    });
    const response = await fetch(`https://api.aladhan.com/v1/calendarByCity/${year}/${month}?${params}`);
    if (!response.ok) throw new Error(`API-Fehler: ${response.status}`);
    const json = await response.json();
    if (json.code !== 200 || !Array.isArray(json.data)) {
        throw new Error('Die API lieferte keine gültigen Gebetszeiten.');
    }
    return json.data;
}

async function loadTimes(search) {
    const id = ++requestId;
    const now = nowIn(TIME_ZONES[search.country]);
    $('fetchTimes').disabled = true;
    setStatus('Gebetszeiten werden geladen …');

    try {
        const days = await fetchMonth(search, now.year, now.month);
        let tomorrow = days[now.day];
        if (!tomorrow) {
            const next = now.month === 12
                ? [now.year + 1, 1]
                : [now.year, now.month + 1];
            tomorrow = (await fetchMonth(search, ...next))[0];
        }
        if (id !== requestId) return;

        current = {
            search,
            days,
            today: days[now.day - 1],
            tomorrow,
            date: now
        };
        render();
        setStatus('');
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(search));
        } catch {
            // Speicher ist nicht verfügbar.
        }
    } catch (error) {
        if (id !== requestId) return;
        console.error(error);
        current = null;
        $('result').hidden = true;
        setStatus(
            'Die Gebetszeiten konnten nicht geladen werden. Prüfe den Stadtnamen und versuche es noch einmal.',
            true
        );
    } finally {
        if (id === requestId) $('fetchTimes').disabled = false;
    }
}

// ---------- Anzeige ----------
function render() {
    const { search, today, date } = current;
    const hijri = today.date.hijri;
    const longDate = new Date(date.year, date.month - 1, date.day)
        .toLocaleDateString('de-DE', {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
            year: 'numeric'
        });

    $('resultCity').textContent = search.city;
    $('resultDate').textContent =
        `${longDate} · ${Number(hijri.day)}. ${HIJRI_MONTHS[hijri.month.number - 1]} ${hijri.year}`;

    $('timesList').replaceChildren(...PRAYERS.map((prayer) => {
        const item = element('li', '', prayer.isPrayer === false ? 'sun' : '');
        item.dataset.key = prayer.key;
        const name = element('span', prayer.name, 'name');
        const turkish = element('small', prayer.turkish);
        turkish.lang = 'tr';
        name.append(turkish);
        item.append(name, element('time', cleanTime(today.timings[prayer.key])));
        return item;
    }));

    $('dayMarks').replaceChildren(...PRAYERS.map((prayer) => {
        const mark = element('i');
        mark.style.left = `${toMinutes(today.timings[prayer.key]) / DAY * 100}%`;
        return mark;
    }));

    const at = (key) => `${toMinutes(today.timings[key]) / DAY * 100}%`;
    const dayBar = document.querySelector('.day-bar');
    dayBar.style.background = toMinutes(today.timings.Isha) > toMinutes(today.timings.Maghrib)
        ? `linear-gradient(90deg, #12356b ${at('Fajr')}, #6cc3c6 ${at('Sunrise')}, #6cc3c6 ${at('Maghrib')}, #12356b ${at('Isha')})`
        : '';

    renderMonth();
    updateClock();
    $('result').hidden = false;
}

function renderMonth() {
    const { days, date } = current;
    $('monthTitle').textContent = 'Alle Zeiten im ' + new Date(date.year, date.month - 1, 1)
        .toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });

    const head = element('tr');
    ['Tag', ...PRAYERS.map((prayer) => prayer.short || prayer.name)].forEach((label) => {
        const cell = element('th', label);
        cell.scope = 'col';
        head.append(cell);
    });
    $('monthHead').replaceChildren(head);

    $('monthBody').replaceChildren(...days.map((day, index) => {
        const row = element('tr', '', index + 1 === date.day ? 'today' : '');
        const weekday = new Date(date.year, date.month - 1, index + 1)
            .toLocaleDateString('de-DE', { weekday: 'short' });
        const label = element('th', `${weekday} ${index + 1}.`);
        label.scope = 'row';
        row.append(
            label,
            ...PRAYERS.map((prayer) => element('td', cleanTime(day.timings[prayer.key])))
        );
        return row;
    }));
}

function updateClock() {
    if (!current) return;

    const now = nowIn(TIME_ZONES[current.search.country]);
    if (now.day !== current.date.day) {
        loadTimes(current.search);
        return;
    }

    const maghrib = toMinutes(current.today.timings.Maghrib);
    const upcoming = PRAYERS
        .filter((prayer) => prayer.isPrayer !== false)
        .map((prayer) => {
            let minutes = toMinutes(current.today.timings[prayer.key]);
            if (prayer.key === 'Isha' && minutes < maghrib) minutes += DAY;
            return { ...prayer, minutes };
        });
    const next = upcoming.find((prayer) => prayer.minutes > now.minutes)
        || {
            ...PRAYERS[0],
            minutes: toMinutes(current.tomorrow.timings.Fajr) + DAY,
            tomorrow: true
        };

    const left = next.minutes - now.minutes;
    const hours = Math.floor(left / 60);
    $('nextLabel').textContent = `${next.name}${next.tomorrow ? ' (morgen)' : ''} in`;
    $('nextCountdown').textContent = hours
        ? `${hours} Std. ${left % 60} Min.`
        : `${left} Min.`;
    $('dayNow').style.left = `${now.minutes / DAY * 100}%`;

    document.querySelectorAll('#timesList li').forEach((item) => {
        item.classList.toggle('is-next', !next.tomorrow && item.dataset.key === next.key);
    });
}

// ---------- Bedienung ----------
function readForm() {
    return {
        city: $('cityName').value.trim(),
        country: $('country').value,
        method: $('method').value
    };
}

function searchFromForm() {
    const search = readForm();
    if (search.city) {
        loadTimes(search);
    } else {
        setStatus('Bitte gib eine Stadt ein.', true);
    }
}

$('searchForm').addEventListener('submit', (event) => {
    event.preventDefault();
    searchFromForm();
});

document.querySelectorAll('[data-city]').forEach((button) => {
    button.addEventListener('click', () => {
        $('cityName').value = button.dataset.city;
        $('country').value = 'Germany';
        searchFromForm();
    });
});

// Bei geänderter Berechnung sofort neu laden, wenn schon Zeiten angezeigt werden
$('method').addEventListener('change', () => {
    if (current) {
        loadTimes({ ...current.search, method: $('method').value });
    }
});

setInterval(updateClock, 15000);
$('year').textContent = new Date().getFullYear();

// Letzte Suche wiederherstellen
try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (saved && saved.city && TIME_ZONES[saved.country]) {
        $('cityName').value = saved.city;
        $('country').value = saved.country;
        $('method').value = saved.method;
        loadTimes(readForm());
    }
} catch {
    // Speicher ist nicht verfügbar.
}

// ---------- Werbeflächen ----------
document.querySelectorAll('.adsbygoogle').forEach(() => {
    try {
        (window.adsbygoogle = window.adsbygoogle || []).push({});
    } catch (error) {
        console.warn('Anzeige konnte nicht geladen werden.', error);
    }
});
