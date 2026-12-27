# Robots from one message

On 25 December 2026 we wrote six requests as a person might write them, and gave each to a fresh coding agent (Claude) with this skill and the web. It could not ask back.
The cat came last, on the same day. Its agent was also told to draw the parts with our `solid.py` and to look for faults in it. It looked up no prices, so all of them are guesses.
What it handed over is here: the body it drew, the walk that itwalks found (for the spider: the program the agent built on it), the request, and what it answered about money, time and problems.
They are designs, tested in simulation: build a prototype first.

Changed since:

- Print files are finer than a screen needs, so the shapes are packed smaller. Sizes, weights, joints and walks are as they were.
- After they were made, the exam changed (`validation/EXAM.md`, log of changes, number 16). The verdicts here are those of the exam of today, so a number can differ from what an agent answered. The dinosaur's agent read WALKS. Now the battery also counts on the bumps, and he gets WALKS, WITH PROBLEMS.
- With number 19 of that log a full battery counts too, while the robot stands. The cola robot's agent read WALKS. Five NiMH cells just charged give its servos 6.9 V where their data sheet allows 6.6, so it gets WALKS, WITH PROBLEMS.
  With four such cells, or with a 2S LiPo and a 6 V BEC, the same robot with the same walk gets WALKS.

`cat/folder/` and `crab/folder/` are the whole folders: print files, program, building guide, shopping list, 3D page, video. The answer, the guide and the print files are as the agent handed them over; in the guides we added a fuse,
and marked it. What itwalks writes (page, video, program, `parts.md`, `report.md`, the numbers) was written again by version 0.2.0 for the same body and the same walk. So `answer.md` has the numbers of that day, and `report.md` those of today:
the cat's agent read 31 of 40 worlds with weak copies of the servo, the crab's 26. With 0.2 it was 24 for both. These 40 worlds are a draw: with other ones we counted 28 to 36 for the cat and 24 to 35 for the crab. In 0.3 the page of the cat says 30, because it also learned to turn, and the worlds are drawn after that.
Since 0.3 the cat's `gait.json` has a new part `drive`: we taught the same walk to turn. The folder still has the walk of that day, without turning.

`python gallery/make.py` runs the exam again and makes the pages, films and pictures of the website and the README from these files. `--stored` runs no exam: it puts the results that lie in the pages of today into a changed `viewer.html`. `about.json` holds the words;
`money` and `minutes` are what the agent said. `minutes` counts everything: reading, drawing, searching for prices, writing the guide.
