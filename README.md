# When Words Are Enough

This is the third Valentine's site I've made. I liked the idea of a rose made out of different ways to say *I love you*, but I wanted to start a little earlier. So you get a seed first. It's just a clump of letters. Plant it and the letters finally have something to say.

[Try it here](https://sudoved.github.io/valentine-2027/)

You can turn the rose around once it's grown. My favorite bit is **Read**: the camera finds a line on one of the petals, and the words lift off it. You can also pick a language yourself. Replay pulls the lettering off the rose and brings back the seed.

The growth animation was baked in Blender. Three.js places the text on the animated shapes, but the shapes themselves aren't drawn. The **32,800** on screen counts all the places a phrase is printed, not 32,800 translations. The list is in [`v3/phrases.tsv`](v3/phrases.tsv): 149 language entries and 146 distinct written phrases.

### Run it locally

With Node.js 22 or newer, run `npm run dev` and open [localhost:4173](http://127.0.0.1:4173/). No `npm install`. Run `npm test` to check the assets, phrase placement, search, and Replay timing. Three.js's license is [here](v3/vendor/THREE-LICENSE.txt).

### Where the code lives

- [rose.js](v3/rose.js): growth, camera, gestures, Read, and Replay.
- [ink-model.js](v3/ink-model.js): baked poses and where each character or phrase sits.
- [ink-webgl.js](v3/ink-webgl.js) and [paper.js](v3/paper.js): WebGL and the Canvas fallback.
- [replay-ink.js](v3/replay-ink.js) and [seed-ink.js](v3/seed-ink.js): motion shared by the two renderers.

The fallback is available at [localhost:4173/?paper](http://127.0.0.1:4173/?paper) for testing.

### Bonus: things that fought back

1. **Alphabet soup.** The first seed was huge, pale, and looked like it was falling apart. It was supposed to be a tiny clump of jumbled characters from different scripts, dense enough to look nearly solid before you got close. The seed doesn't say anything. The rose does.
2. **Two fake ways to grow a plant.** I tried growing it in Three.js, then tried a canvas cutaway with soil. Neither looked like germination. I dropped the scenery and moved the growth to Blender so I could work on the plant itself.
3. **The first two leaves were the worst.** They popped open like little hinges. The stem stretched, and the branches and prickles just showed up. I went back through the order: shoot first, seed leaves unfolding, stem and new leaves developing in stages, then a bud that actually opens.
4. **The first bloom wasn't much of a rose.** It was a round pink rosette on a thick green stalk. Looking at real roses helped more than fiddling with the same model. The petals got deeper reds and curled at different angles, and the stem got thinner and more olive-brown.
5. **The peanut incident.** For a while the seed cracked in half like a peanut and the shoot wasn't even attached to it. Then the seed was barely visible at the start. Now the shoot comes through one small opening, and the seed fades out instead of suddenly vanishing.
6. **The words either looked like scribbles or sat on black shapes.** The stem and leaves were too sparse, but solid black backing made the whole plant look like a model with text pasted on. I took the backing out, packed the letters closer, and let the ones farther back fade. The first pass was too sensitive: a tiny drag changed the colors, and you could still see too much green through the rose. Softening the edges and making the depth changes gentler helped.
7. **Read had to read an actual petal.** A white label floating in front of the rose wasn't it. Now the camera turns to a phrase that's really there and lifts it off the petal in dark red. I also replaced the phrase list and stopped treating the number of times a phrase is drawn as the number of translations.
8. **You could spin the rose offscreen.** Fast drags used to move the view so far the rose disappeared. Now the drag turns the model itself. The end of the growth animation and the return to Overview both used to jump; now the camera and text settle before you get control back.
9. **The SoundCloud rabbit hole.** The original *Angel* by Massive Attack wasn't playable for me in India. I listened to a ridiculous number of uploads and found an edit that fit, but its player still wanted a separate click. The final version uses a short original cue that starts when you plant the seed.
10. **The last little things weren't that little.** The language picker cut the scroll list off at 15, clicking outside didn't always get you back to the rose, and one phone-size layout put the caption into the bloom. The motion file was also 8.5 MB. Storing the differences between poses got it to 1.2 MB without changing the animation.
