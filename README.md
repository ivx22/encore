# Encore

*Hear any song as if you were there.*

<img src="docs/popup.png" width="300" align="right" alt="Encore's popup with the Live stadium venue selected">

Encore is a browser extension for Firefox and Chrome that puts the music you're already playing somewhere else: a packed stadium, a small club, a cathedral, or the flat next door. It works on YouTube and many other sites that play audio or video.

It started as a search for a simple pitch and speed tool for Firefox. The stadium was meant to be an extra.

### Venues

Fourteen places, from Live stadium and Festival field to Subway tunnel and Old radio. Drag your seat closer to the stage or towards the back, choose how much of the room you hear, and add a crowd that reacts to the music.

### Auto

Listens to the song, picks a setting that suits it, and opens the sound up when the chorus lands. Hold a button to compare with the original.

### Pitch, speed and tone

Change the key without changing the tempo, or the other way round. There's an equaliser, bass and stereo width, plus one-tap modes such as Slowed + reverb, Nightcore, 8D orbit, Karaoke and Late night.

### The small things

- Loop any part of a song
- See its key and BPM (good estimates, not gospel)
- Remember the sound you chose for each song
- Fade out with a sleep timer
- Float the controls on the page, or use keyboard shortcuts

### Studio

Open your own audio files, shape them with the same controls, and export the result as a WAV.

## What to expect

Every song is mixed differently, so the same settings won't suit them all. One track fills the stadium, another turns to mush. Treat these as starting points and adjust by ear:

| For | Try |
|---|---|
| Big choruses, rock, pop anthems | Live stadium, Room 60–80%, Crowd 20–40% |
| Dance and electronic | Club or Underground, Room 40–60%, a little bass |
| Acoustic, piano, vocals | Concert hall or Jazz bar, Room 30–50%, no crowd |
| Busy or very loud songs | A smaller venue, or Room under 50% |
| Live recordings | Low Room, no crowd: they already have both |

- **Headphones** make the biggest difference, and 8D orbit needs them.
- **Pitch** sounds most natural within 2 or 3 semitones.
- **Karaoke** lowers vocals mixed in the centre. Some songs barely change, and some lose other parts too.
- **Auto** is making a guess. With **Remember for this song** ticked, its timing gets better from the second play.
- **Each venue** shows a short tip on what it works best with.
- **Some sites** block audio processing. Encore tells you, and the song plays as normal.

## Install

Encore isn't in any store, so you add it by hand. First, download this repo (**Code → Download ZIP**) and unzip it somewhere you'll keep it.

**Firefox** (142 or later)

1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on** and pick `ext/manifest.json`.

Firefox removes it when you quit, so load it again next time.

**Chrome** (148 or later)

1. Open `chrome://extensions` and turn on **Developer mode**, top right.
2. Click **Load unpacked** and pick the `ext` folder.

It stays after a restart, as long as you don't move or delete the folder. To set keys for pitch up and down, open `chrome://extensions/shortcuts`.

**Edge, Brave, Opera and Vivaldi** are built on Chrome, so the Chrome steps should work there too, but I haven't tested them. **Safari** isn't supported.

Then reload any tab that was already playing music.

## Privacy

Everything runs on your computer. Encore collects nothing and sends nothing.

---

<sub>Built with the Web Audio API and no libraries. The crowds are real CC0 recordings; [thank you to the people who made them](ext/sounds/CREDITS.txt).</sub>
