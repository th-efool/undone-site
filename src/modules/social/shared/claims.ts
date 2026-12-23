/** True or nonsense: what friends try on each other. Each one is well documented; `why` settles the argument. */
export interface ClaimText {
  text: string;
  truth: boolean;
  why: string;
}
export const CLAIMS: readonly ClaimText[] = [
  { text: 'An octopus has three hearts.', truth: true, why: 'Two for the gills, one for everything else.' },
  { text: 'Goldfish forget everything after three seconds.', truth: false, why: 'They can remember things for months.' },
  { text: 'Wombats do cube-shaped droppings.', truth: true, why: 'Their gut really does press them into cubes.' },
  { text: 'You can see the Great Wall of China from the Moon.', truth: false, why: 'It’s long, but far too narrow. Nobody who went there saw it.' },
  { text: 'Scotland’s national animal is the unicorn.', truth: true, why: 'It has been on the royal arms for centuries.' },
  { text: 'Vikings wore helmets with horns.', truth: false, why: 'The horns came from costume designers in the 1800s.' },
  { text: 'A banana is a berry. A strawberry isn’t.', truth: true, why: 'To a botanist, both halves of that are right.' },
  { text: 'We only use ten percent of our brains.', truth: false, why: 'You use all of it, even asleep.' },
  { text: 'Sharks were around before trees.', truth: true, why: 'By tens of millions of years.' },
  { text: 'Lightning never strikes the same place twice.', truth: false, why: 'It hits the Empire State Building about twenty times a year.' },
  { text: 'On Venus, a day is longer than a year.', truth: true, why: 'It turns more slowly than it goes round the Sun.' },
  { text: 'Napoleon was tiny.', truth: false, why: 'He was about average for his time, around 1.7 metres.' },
  { text: 'Butterflies taste with their feet.', truth: true, why: 'They land on lunch to find out if it’s lunch.' },
  { text: 'Bats are blind.', truth: false, why: 'They all can see, and some see very well.' },
  { text: 'Cleopatra lived closer to the Moon landing than to the building of the Great Pyramid.', truth: true, why: 'By about five hundred years.' },
  { text: 'Red makes bulls angry.', truth: false, why: 'They can hardly tell red apart. It’s the waving they mind.' },
  { text: 'A group of flamingos is called a flamboyance.', truth: true, why: 'Somebody got to choose, and chose well.' },
  { text: 'Penguins have no knees.', truth: false, why: 'They do. They keep them under the coat.' },
  { text: 'The shortest war in history was over in less than an hour.', truth: true, why: 'Britain and Zanzibar, 1896.' },
  { text: 'The Sahara is the biggest desert on Earth.', truth: false, why: 'Antarctica is. A desert only has to be dry.' },
  { text: 'Some turtles can breathe through their bottoms.', truth: true, why: 'It gets them through winter under the ice.' },
  { text: 'Einstein failed maths at school.', truth: false, why: 'He had mastered calculus before he was fifteen, by his own account.' },
  { text: 'Oxford University is older than the Aztec empire.', truth: true, why: 'People were teaching there more than 300 years earlier.' },
  { text: 'A coin dropped from a skyscraper could kill you.', truth: false, why: 'It flutters down. It would sting a bit.' },
];
