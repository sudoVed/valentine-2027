# When Words Are Enough

This is the third Valentine's site I've made. I liked the idea of a rose made out of different ways to say *I love you*, but I wanted to start a little earlier. So you get a seed first. It's just a clump of letters. Plant it and the letters finally have something to say.

[Try it here](https://sudoved.github.io/valentine-2027/)

You can turn the rose around once it's grown. My favorite bit is **Read**: the camera finds a line on one of the petals, and the words lift off it. You can also pick a language yourself.

The growth animation was baked in Blender. Three.js places the text on the animated shapes, but the shapes themselves aren't drawn. The **32,800** on screen counts all the places a phrase is printed, not 32,800 translations. The list is in [`v3/phrases.tsv`](v3/phrases.tsv): 149 language entries and 146 distinct written phrases.

### Run it locally

With Node.js 22 or newer, run `npm run dev` and open [localhost:4173](http://127.0.0.1:4173/). No `npm install`. Run `npm test` for the asset and search checks. Three.js's license is [here](v3/vendor/THREE-LICENSE.txt).

### Bonus: things that fought back

- The first seed looked like a peanut cracking open. The shoot looked like it had nothing to do with the seed. The fix was one small opening with the shoot growing out of it, not another shell animation.
- The early leaves looked like someone had stamped them onto a pole. That's why the growth moved to Blender: the stem needed to lengthen in sections, and the leaves needed time to unfold.
- With no solid faces, you could see the green under the flower straight through the petals. Putting the faces back made it look like text printed on a model. Now the letters further back fade instead. I had to tone that down too, because nudging the rose made the colors shuffle.
- A fast drag used to send the camera through the rose. Now you turn the model itself. Getting back to the full rose is a separate camera move, not a snap.
- I had *Angel* by Massive Attack in mind, but the SoundCloud embed didn't work the way I wanted. The short cue in this version starts when you plant the seed. No extra Play button.
- The motion file was 8.5 MB. Saving the differences between poses instead of every position outright got it down to 1.2 MB without changing the animation.
