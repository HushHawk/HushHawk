// Outline of Florida and the spots of the counties we work in, for the small maps (viewBox 0 0 200 175).
export const FL_PATH = 'M3,3 L68,3 L71,11 L105,13 L138,15 L156,11 L160,22 L166,45 L178,73 L179,87 L190,115 L192,129 L190,148 L182,165 L170,168 L162,160 L149,143 L145,126 L135,115 L126,101 L123,87 L125,64 L120,55 L110,42 L100,32 L90,28 L78,34 L65,40 L57,34 L45,25 L30,20 L12,21 L5,22 Z';
export const FL_DOTS = { DUV: [151, 22], STJ: [157, 32], CLY: [146, 31], NAS: [149, 14], FLAG: [161, 46], FLA: [161, 46], POL: [146, 88], PUT: [150, 42], VOL: [165, 57] };

// County codes used in our data, and a name key that matches Census names ("St. Johns", "Miami-Dade", "DeSoto").
export const FL_CODE_NAMES = { DUV: 'Duval', STJ: 'St. Johns', CLY: 'Clay', NAS: 'Nassau', FLAG: 'Flagler', FLA: 'Flagler', POL: 'Polk', PUT: 'Putnam', VOL: 'Volusia' };
export const countyKey = n => String(n || '').toLowerCase().replace(/ county$/, '').replace(/^saint /, 'st. ').replace(/[^a-z]/g, '');
