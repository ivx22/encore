(() => {
  const VENUES = [
    { id: "none", name: "No venue", blurb: "Just the track", best: "Every song is mixed differently, so adjust by ear.",
      plan: "none" },
    { id: "stadium", name: "Live stadium", blurb: "80,000 people, open roof", best: "Best with rock and pop anthems. Room 70, Crowd 30.",
      plan: "stadium",
      rt: [5.2, 3.6, 1.5], pre: 70, size: 55, build: .12, echoes: [[135, .5, -.6], [190, .42, .7], [310, .3, .2], [430, .18, -.4]],
      hp: 32, lp: 9500, low: 4, mid: -1.5, wet: .62, dry: .72 },
    { id: "arena", name: "Arena", blurb: "Indoor, sold out", best: "Best with pop, rock and hip-hop. Room 60, Crowd 30.",
      plan: "arena",
      rt: [3.4, 2.7, 1.3], pre: 42, size: 32, build: .06, echoes: [[95, .4, .5], [150, .3, -.5]],
      hp: 30, lp: 11500, low: 3, mid: -1, wet: .55, dry: .78 },
    { id: "festival", name: "Festival field", blurb: "Open air, big subs", best: "Best with dance and rock. Room 60, Crowd 25.",
      plan: "festival",
      rt: [1.6, .9, .4], pre: 25, size: 70, build: .02, echoes: [[180, .55, .3], [260, .32, -.5], [390, .2, .4]],
      hp: 28, lp: 10500, low: 5, mid: -1, wet: .4, dry: .85 },
    { id: "club", name: "Club", blurb: "Dance floor, heavy low end", best: "Best with dance music. Room 50 and a little bass.",
      plan: "club",
      rt: [.9, .65, .35], pre: 9, size: 8, build: .01, echoes: [],
      hp: 26, lp: 13500, low: 7, mid: -2, wet: .4, dry: .9 },
    { id: "underground", name: "Underground", blurb: "Concrete bunker rave", best: "Best with techno and heavy beats. Room 50.",
      plan: "underground",
      rt: [2.6, 1.7, .7], pre: 14, size: 11, build: .015, echoes: [[62, .45, -.7], [118, .3, .7]],
      hp: 30, lp: 7000, low: 7, mid: -2.5, wet: .6, dry: .75 },
    { id: "tunnel", name: "Subway tunnel", blurb: "Busker at the far end", best: "Best with a solo voice or guitar. Room 50, no crowd.",
      plan: "tunnel",
      rt: [2.8, 3.2, 1.6], pre: 20, size: 5, build: .03, echoes: [[84, .5, 0], [168, .36, 0], [252, .25, 0], [336, .16, 0]],
      hp: 110, lp: 7500, low: -1, mid: 2, wet: .7, dry: .6 },
    { id: "hall", name: "Concert hall", blurb: "Warm wood, velvet seats", best: "Best with acoustic and piano. Room 40, no crowd.",
      plan: "hall",
      rt: [2.4, 2.1, 1.3], pre: 24, size: 17, build: .03, echoes: [],
      hp: 24, lp: 14000, low: 1.5, mid: 0, wet: .5, dry: .8 },
    { id: "cathedral", name: "Cathedral", blurb: "Stone, seven-second tail", best: "Best with slow songs and choirs. Room 40, no crowd.",
      plan: "cathedral",
      rt: [6.8, 5.6, 2.2], pre: 48, size: 24, build: .1, echoes: [],
      hp: 45, lp: 9000, low: 1, mid: 0, wet: .75, dry: .55 },
    { id: "bar", name: "Jazz bar", blurb: "Small room, close stage", best: "Best with jazz and soft vocals. Room 40.",
      plan: "club",
      rt: [.5, .5, .32], pre: 5, size: 5, build: .004, echoes: [],
      hp: 40, lp: 12000, low: 2, mid: 1, wet: .38, dry: .9 },
    { id: "nextdoor", name: "Party next door", blurb: "Through the wall", best: "Best with bass-heavy songs: only the lows get through.",
      plan: "nextdoor",
      rt: [.9, .5, .2], pre: 6, size: 6, build: .01, echoes: [],
      hp: 30, lp: 320, low: 6, mid: 0, wet: .4, dry: .9 },
    { id: "car", name: "Car with subs", blurb: "Windows up", best: "Best with hip-hop. Turn Room down if it booms.",
      plan: "car",
      rt: [.22, .12, .06], pre: 1, size: 1.2, build: .001, echoes: [],
      hp: 34, lp: 9000, low: 9, mid: -2, wet: .3, dry: .9 },
    { id: "bathroom", name: "Bathroom", blurb: "Tiles everywhere", best: "Best with vocals and acoustic songs. Room 45.",
      plan: "room",
      rt: [.6, 1.1, .9], pre: 2, size: 2, build: .001, echoes: [],
      hp: 120, lp: 15000, low: -2, mid: 2, wet: .55, dry: .75 },
    { id: "underwater", name: "Underwater", blurb: "Bottom of the pool", best: "Best with slow, dreamy songs. It’s meant to be muffled.",
      plan: "water",
      rt: [2.4, 1.2, .3], pre: 10, size: 9, build: .05, echoes: [],
      hp: 30, lp: 480, low: 3, mid: 0, wet: .8, dry: .7 },
    { id: "radio", name: "Old radio", blurb: "Kitchen shelf, 1962", best: "Best with older songs. It’s meant to sound thin.",
      plan: "room",
      rt: [.3, .3, .2], pre: 2, size: 3, build: .002, echoes: [],
      hp: 380, lp: 3400, low: 0, mid: 4, wet: .2, dry: 1 }
  ];

  const DEFAULTS = {
    auto: false, intensity: .5, boost: 0, thin: 0,
    env: "none", amount: .8, seatX: 0, seatY: .35,
    crowd: 0, crowdType: "concert", crowdReact: .5, crowdFar: .2,
    semis: 0, cents: 0, speed: 1, link: false,
    bass: 0, punch: 0, eq: [0, 0, 0, 0, 0, 0], vocal: 0, width: 1, spin: 0, lofi: 0, even: 0, volume: 1
  };
  const CROWDS = [
    { id: "concert", name: "Open-air concert", blurb: "Big outdoor show, whistles and shouts" },
    { id: "arena", name: "Pop arena", blurb: "Screaming fans" },
    { id: "stadium", name: "Sports stadium", blurb: "Football and hockey crowds" },
    { id: "gig", name: "Small gig", blurb: "A few loud friends up close" },
    { id: "applause", name: "Applause", blurb: "Clapping and cheers" },
    { id: "chatter", name: "Chatter", blurb: "A thousand people talking" }
  ];
  const EQ_BANDS = [60, 170, 500, 1500, 5000, 12000];

  const MODES = [
    { name: "Bass boost", set: { bass: .6 } },
    { name: "Earthquake", set: { bass: 1, eq: [5, 2, -2, 0, 1, 1] } },
    { name: "Slowed + reverb", set: { speed: .85, link: true, env: "hall", amount: .9, seatY: .7, crowd: 0 } },
    { name: "Nightcore", set: { speed: 1.25, link: true } },
    { name: "8D orbit", set: { spin: 1, env: "hall", amount: .35, crowd: 0 } },
    { name: "Karaoke", set: { vocal: 1 } },
    { name: "Lo-fi", set: { lofi: .85, speed: .94, link: true } },
    { name: "Late night", set: { even: .8, eq: [-12, -4, 3, 3, -10, -12], volume: .6 } }
  ];

  const modeOn = (m, state) => Object.entries(m.set).every(([k, v]) => String(state[k]) === String(v));
  const clock = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, "0")}`;
  globalThis.Encore = Object.assign(globalThis.Encore || {}, { VENUES, CROWDS, DEFAULTS, EQ_BANDS, MODES, modeOn, clock });
})();
