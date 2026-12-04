/** The About sheet: how to play, the story, and credits. */
export function About({ onReplay }: { onReplay?: (() => void) | undefined }) {
  return (
    <div className="about">
      <h3>How it works</h3>
      {onReplay && (
        <button type="button" className="btn quiet replay" onClick={onReplay}>
          Show me the practice loom again
        </button>
      )}
      <p>
        A real loom makes patterns from three things. Each warp column is threaded through a shaft (the numbers on
        top). Each row uses a treadle (the letters on the side). The tie-up decides which shafts each treadle lifts.
      </p>
      <p>
        You set the tie-up. Where a lifted shaft meets a row, the warp shows. Everywhere else, the weft does. Match
        the pattern in the corner and the cloth is yours.
      </p>
      <p>
        Patterns start gentle on Monday and grow through the week. At the weekend two columns lose their threading,
        and you work those out too.
      </p>
      <h3>The blanket</h3>
      <p>
        When you finish, pick a colourway. Your strip is stitched into today's band of this community's blanket,
        next to everyone else's. Each month becomes one blanket.
      </p>
      <h3>Why Loom</h3>
      {/* TODO(jemima-verify): confirm this wording before launch. Keep it to what is true and sourced. */}
      <p>
        Loom is made by a developer in Lesotho. The motifs are original geometric designs inspired by the textile
        geometry of Southern Africa. They aren't copies of any real blanket, and we don't claim meanings for them.
      </p>
      <p>Built with calm, accessible play in mind: no timer, free undo, colour is never the only cue.</p>
      <h3>Credits</h3>
      <p>
        Type: Atkinson Hyperlegible (Braille Institute) and DM Serif Display, both under the SIL Open Font License.
        Sounds are made in your browser.
      </p>
    </div>
  );
}
