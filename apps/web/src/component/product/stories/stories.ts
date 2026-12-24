import type { StaticImageData } from 'next/image';
import plantingStandIn from '@/assets/intervention-planting.jpg';
import courtown from '@/assets/product-projects/courtown.jpg';
import donana from '@/assets/product-projects/donana.jpg';
import ferncliffe from '@/assets/product-projects/ferncliffe.jpg';
import plantForGhana from '@/assets/product-projects/plant-for-ghana.jpg';
import courtownPlanting from '@/assets/product-stories/courtown-planting.jpg';
import donanaPlantingLines from '@/assets/product-stories/donana-planting-lines.jpg';
import ferncliffeSign from '@/assets/product-stories/ferncliffe-sign.jpg';
import midaCreekCart from '@/assets/product-stories/mida-creek-cart.jpg';
import midaCreekNursery from '@/assets/product-stories/mida-creek-nursery.jpg';
import midaCreek from '@/assets/product-stories/mida-creek.jpg';
import plantForGhanaNursery from '@/assets/product-stories/plant-for-ghana-nursery.jpg';
import spessart from '@/assets/product-stories/spessart.jpg';
import farmStandIn from '@/assets/testimonial-terre.jpg';
import { IS_PREVIEW } from '../routes';

export interface StoryPhoto {
  src: StaticImageData;
  alt: string;
  className?: string;
  /** Not from this team. The page says so on the photo until a real one arrives. */
  standIn?: boolean;
}

export interface StorySection {
  heading: string;
  paragraphs: string[];
  /** Shown under the text. */
  photo?: StoryPhoto;
}

export interface Story {
  slug: string;
  /**
   * A draft shows only while the product page is at its preview address. Set to
   * 'published' once the team in the story has read and approved it.
   */
  status: 'draft' | 'published';
  team: string;
  /** The small green line, together with the country. */
  topic: string;
  country: string;
  title: string;
  summary: string;
  photo: StoryPhoto;
  sections: StorySection[];
  /** The project's public page, where its records can be checked. */
  projectUrl?: string;
  /** For drafts: what is still open. Shown on the draft only. */
  toConfirm?: string[];
}

const projectUrl = (slug: string) => `https://web.plant-for-the-planet.org/en/${slug}`;

/** When the numbers below were read from the published TreeMapper records. */
export const RECORDS_READ_ON = '24 December 2026';

/**
 * The first story is the big one on the product page, the rest fill the side
 * column in this order.
 *
 * This repo is public. A story here can be read by anyone, even as a draft, so
 * write only what is already public or what the team has agreed to.
 *
 * Facts come from the projects' own descriptions on
 * web.plant-for-the-planet.org. Planting areas, sample trees, species and dates
 * come from their published TreeMapper records. Do not add a result, a number
 * or a quote without a source.
 */
const STORIES: Story[] = [
  {
    slug: 'mida-creek',
    status: 'draft',
    team: 'Mida Bidii Yetu Na Kazi Restoration Women Group',
    topic: 'Mangroves',
    country: 'Kenya',
    title: "A women's group bringing back the mangroves of Mida Creek",
    summary:
      'Mida Bidii Yetu Na Kazi Restoration Women Group plants mangroves on three sites along the creek, with the whole community.',
    photo: {
      src: midaCreek,
      alt: 'Women planting mangrove seedlings in Mida Creek, Kenya',
      className: 'object-[50%_65%]',
    },
    sections: [
      {
        heading: 'Why the creek needs its mangroves',
        paragraphs: [
          'Mida Creek lies on the coast of Kenya and is part of a UNESCO Biosphere Reserve. Many migratory birds stop here, and green turtles come to feed.',
          'Life is hard for many families around the creek, and the mangrove forest is often the only place left to get wood. Where too many trees are cut, the coast washes away faster, and wood for cooking and building becomes hard to find.',
          "It is a problem along the whole coast. Kenya's plan for its mangroves, written for 2017 to 2027, says that at least 40% of them are degraded.",
        ],
      },
      {
        heading: 'From the nursery to the mud',
        paragraphs: [
          'The community leads the work. The group planted its first trees in July 2018, and 57 people now work in the project.',
          'They grow the seedlings in their own nursery. Donkey carts and canoes bring them to the planting sites, and the women plant them by hand in the mud. They plant all year round.',
        ],
        photo: {
          src: midaCreekCart,
          alt: 'Two donkeys pull a cart full of seedlings across the sand while women carry more on their heads',
        },
      },
      {
        heading: 'What they record in TreeMapper',
        paragraphs: [
          'The group has recorded its planting in TreeMapper since July 2022. Each planting is an area on the map, with the date, the species and the number of trees.',
          'There are now 45 of these areas, with more than 200,000 mangroves of four species. Inside them, the team measured the height and width of 193 sample trees, one by one.',
          "The records also show on the project's public page, so anyone can see where the mangroves were planted.",
        ],
        photo: { src: midaCreekNursery, alt: 'Rows of young mangrove seedlings in small bags at the nursery' },
      },
      {
        heading: 'What comes next',
        paragraphs: [
          'The goal is two million trees. The group also wants to start more ecotourism around the creek. That would give families another income, and the mangroves some rest.',
        ],
      },
    ],
    projectUrl: projectUrl('mangrove-ecosystem-rehabilitation-and-restoration'),
    toConfirm: [
      'The group has read the story and agrees to it.',
      'The people in the photos agree to be shown here.',
      'A quote from someone who records in the field, with their consent.',
    ],
  },
  {
    slug: 'childfund-kenya',
    status: 'draft',
    team: 'ChildFund Kenya',
    topic: 'Farmland',
    country: 'Kenya',
    title: 'ChildFund Kenya brings trees back to farmland in Makueni',
    summary: 'Farmers add trees next to their crops and livestock, and young people help to collect the data.',
    photo: {
      src: farmStandIn,
      alt: 'A young tree growing in dry farm soil',
      className: 'object-[50%_35%]',
      standIn: true,
    },
    sections: [
      {
        heading: 'Trees on working farms',
        paragraphs: [
          'Makueni is a dry county in the south-east of Kenya. ChildFund Kenya works here with farming families who want trees back on their land.',
          'The trees do not replace the farm. They grow next to the crops and the livestock, so families keep the land they need for food.',
        ],
      },
      {
        heading: 'What they record in TreeMapper',
        paragraphs: [
          'Teams go to the farms and record the planting in TreeMapper. They mark each planting as an area on the map, with the species and the number of trees.',
          'Young people help to collect this data, so they learn the work and see where the trees in their area are.',
        ],
      },
    ],
    toConfirm: [
      'ChildFund Kenya has read the story, corrected it and agrees to it.',
      'Who records, since when, and what the records changed for the team.',
      'One result they are happy to share, with its date and source.',
      'Real photos from the farms, with consent, to replace the stand-in.',
    ],
  },
  {
    slug: 'beaconhouse',
    status: 'draft',
    team: 'Beaconhouse',
    topic: 'Schools',
    country: 'Pakistan',
    title: 'Teachers in Beaconhouse schools track the trees they plant',
    summary: 'Teachers record school planting in TreeMapper today. Students join next.',
    photo: {
      src: plantingStandIn,
      alt: 'A team planting trees on an open hillside',
      className: 'object-[50%_40%]',
      standIn: true,
    },
    sections: [
      {
        heading: 'Teachers go first',
        paragraphs: [
          'Beaconhouse runs schools across Pakistan. When a school plants trees, its teachers record them in TreeMapper.',
          'Every tree gets a place on the map, with its species and the day it was planted. The school can find it again next year, even when a new class has taken over.',
        ],
      },
      {
        heading: 'Students join next',
        paragraphs: [
          'The next step is to bring in the students. They can go back to the trees at their own school, measure how much they have grown and add a new photo.',
        ],
      },
    ],
    toConfirm: [
      'Beaconhouse has read the story, corrected it and agrees to it.',
      'How many schools take part, and why they started to track their trees.',
      'A quote from a teacher and, if possible, a student, with consent.',
      'Real photos, with consent from parents, to replace the stand-in.',
    ],
  },
  {
    slug: 'ghana',
    status: 'draft',
    team: 'Plant-for-Ghana',
    topic: 'Savanna and farms',
    country: 'Ghana',
    title: 'Native forest and farm trees, side by side',
    summary: 'A project that began with one community now also works on cocoa farms in the Ashanti Region.',
    photo: {
      src: plantForGhana,
      alt: 'A smiling woman holding up a tree seedling in each hand in a green field',
      className: 'object-[50%_22%]',
    },
    sections: [
      {
        heading: 'Two kinds of planting',
        paragraphs: [
          'Plant-for-Ghana began with the Bampewa community. Together they chose a plan with two parts: a mix of native trees to bring the forest back, and useful trees that give farmers an income.',
          'Much of the old forest was cut for timber and charcoal, or lost to grazing and bush fires. That is why the team also makes firebreaks and goes on fire patrols.',
        ],
        photo: { src: plantForGhanaNursery, alt: 'Three people at work among young trees in a shaded nursery' },
      },
      {
        heading: 'Cocoa farms next to a forest',
        paragraphs: [
          'In 2026 the project grew to a second place, in the Ashanti Region. Here the team helps cocoa farmers in Tebeso I, Tebeso II and nearby communities to add native trees to their farms.',
          'The farms are next to the FUM Headwaters forest reserve, where several rivers begin and the rare White-necked Rockfowl breeds. When farms do better, there is less reason to cut the forest.',
        ],
      },
      {
        heading: 'What they record in TreeMapper',
        paragraphs: [
          'The first planting went on the map in July 2021. Today there are more than 230 planting areas. Most of them date from 2026, the year the cocoa farms joined.',
          'The team measured 460 sample trees and recorded more than 20 species, from cashew and mango to baobab. Direct seeding and maintenance are on the map too.',
        ],
      },
      {
        heading: 'What comes next',
        paragraphs: [
          'The long-term goal is ten million trees in the savanna of Ghana. The project also wants to create jobs in the villages, for example with beekeeping for women and young people.',
        ],
      },
    ],
    projectUrl: projectUrl('plant-for-ghana'),
    toConfirm: [
      'The team in Ghana has read the story and agrees to it.',
      'How they kept their records before TreeMapper.',
      'A quote from someone in the field team, with their consent.',
    ],
  },
  {
    slug: 'spain',
    status: 'draft',
    team: 'Plant-for-the-Planet Spain Foundation',
    topic: 'After a wildfire',
    country: 'Spain',
    title: 'After the 2017 fire, the forest gets a second start',
    summary: 'A team brings back the burned land around Doñana, a key stop for millions of birds.',
    photo: { src: donana, alt: 'Three deer standing behind a pine trunk at dusk' },
    sections: [
      {
        heading: 'One fire, close to 10,000 hectares',
        paragraphs: [
          'Doñana is one of the most valuable protected areas in Europe. Millions of birds rest here on their way between Africa and Europe, and it is the last home of many threatened species.',
          'In 2017 a wildfire burned close to 10,000 hectares of forest around it.',
        ],
      },
      {
        heading: 'Step by step',
        paragraphs: [
          'Plant-for-the-Planet Spain works with the local authorities to restore the land in phases. The first phase began in 2021 and covered 431 hectares.',
          'It is now part of “One million trees for Andalusia”. More than 600,000 of these trees are in the ground.',
        ],
        photo: {
          src: donanaPlantingLines,
          alt: 'The restored land from above, with curved planting lines that follow the shape of the hills',
        },
      },
      {
        heading: 'What they record in TreeMapper',
        paragraphs: [
          'The team mapped 148 planting areas between December 2021 and March 2025, almost all of them on site with the app.',
          'Stone pine is the main tree here. The records also list cork oak, wild olive, two kinds of juniper and more, twelve species in all.',
          'To follow how the trees do, the team measured the height and width of more than 1,700 sample trees by hand.',
        ],
      },
      {
        heading: 'More than planting',
        paragraphs: [
          'The project also wants to create work in the area, teach about the forest and build a local group of young Plant-for-the-Planet Ambassadors.',
        ],
      },
    ],
    projectUrl: projectUrl('donana-restoration-project-phase-i'),
    toConfirm: [
      'The team in Spain has read the story and agrees to it.',
      'What the records changed in how they plant or care for the trees.',
      'A quote from someone in the field team, with their consent.',
    ],
  },
  {
    slug: 'germany',
    status: 'draft',
    team: 'Klimahelden, Plant-for-the-Planet',
    topic: 'Mixed forest',
    country: 'Germany',
    title: 'Making the Spessart forest ready for dry summers',
    summary: 'Drought left gaps in the forest around Aschaffenburg. Now a mix of native trees is planted there.',
    photo: { src: spessart, alt: 'A forest from above, with bare ground between the trees' },
    sections: [
      {
        heading: 'A forest under stress',
        paragraphs: [
          'The Spessart is the largest connected area of mixed broadleaf forest in Germany. Dry, hot years have left their mark on it.',
          'Trees that lack water cannot defend themselves well. Bark beetles and fungi then kill trees that were already weak.',
        ],
      },
      {
        heading: 'Many species instead of one',
        paragraphs: [
          'The project plants a mix that should cope better with a warmer climate. It gives first place to native trees that have become rare, such as small-leaved lime, field maple, wild pear and yew.',
        ],
      },
      {
        heading: 'What they record in TreeMapper',
        paragraphs: [
          'The first planting, in Mainaschaff at the end of October 2021, is on the map: 249 trees, in equal parts Norway maple, wild cherry and small-leaved lime.',
          'Five of them are sample trees, each with its own height and width. When the team comes back, it knows which trees to measure again.',
        ],
      },
      {
        heading: 'What comes next',
        paragraphs: [
          'The next goal is 300,000 new trees for the Spessart, Aschaffenburg, Alzenau and Mainaschaff. With its partners, the project wants to plant one million trees in Germany by 2030.',
        ],
      },
    ],
    projectUrl: projectUrl('wiederaufforstung-deutschland'),
    toConfirm: [
      'The team in Germany has read the story and agrees to it.',
      'Only the first planting is in TreeMapper. Where are the later ones recorded?',
      'What part children and Academies play.',
    ],
  },
  {
    slug: 'ferncliffe',
    status: 'draft',
    team: 'Ferncliffe Forest Wilding',
    topic: 'Rare forest',
    country: 'South Africa',
    title: 'A small team that knows every tree it plants',
    summary: 'In Ferncliffe, about 900 trees are mapped one by one, from more than 50 species.',
    photo: { src: ferncliffe, alt: 'A man pulling down bamboo next to a large old tree' },
    sections: [
      {
        heading: 'A forest full of the wrong plants',
        paragraphs: [
          'Ferncliffe, in KwaZulu-Natal, is one of the last pieces of eastern mistbelt forest, a type of forest that is endangered. Large mammals and many birds still live here.',
          'More than 50 kinds of invasive plants have moved in. Creepers climb up even the tallest trees and kill them.',
        ],
        photo: {
          src: ferncliffeSign,
          alt: 'A sign in the forest that reads “Forest restoration in progress”, with people at work behind it',
        },
      },
      {
        heading: 'Slow on purpose',
        paragraphs: [
          'The team calls itself the “Slow Food” of restoration. It does not clear everything at once, because young trees need the shade. It takes out invasive plants bit by bit and plants local trees in between.',
          'The saplings are older and stronger than usual. The team waters them and protects them from animals until they can stand on their own. This takes many hands, and that is part of the plan: the project wants to create decent jobs that pay more than the minimum wage.',
        ],
      },
      {
        heading: 'What they record in TreeMapper',
        paragraphs: [
          'Every tree is recorded on its own, with its species, its place, its height and its width. The first ones are from May 2021. Now there are about 900, from more than 50 species.',
          'With so many species growing between older trees, the map is what helps the team find each one again. The removal of invasive plants is recorded too.',
        ],
      },
      {
        heading: 'What comes next',
        paragraphs: [
          'The forest is known as a nature reserve, but the law does not protect it as one yet. That process has started. The team is also building its own nursery and later wants to grow medicinal plants, so that fewer are taken from the forest.',
        ],
      },
    ],
    projectUrl: projectUrl('ferncliffe-forest-wilding-1'),
    toConfirm: [
      'The team has read the story and agrees to it.',
      'How they use the map when they go back to care for a tree.',
      'A quote from someone in the team, with their consent.',
    ],
  },
  {
    slug: 'courtown',
    status: 'draft',
    team: 'Seal Rescue Ireland',
    topic: 'River and coast',
    country: 'Ireland',
    title: 'Why a seal rescue team plants trees along a river',
    summary: 'The water in the local river was poor. So Seal Rescue Ireland started to plant native trees on its banks.',
    photo: { src: courtown, alt: 'A man digging a planting hole in long grass at sunset' },
    sections: [
      {
        heading: 'It started with the water',
        paragraphs: [
          'Seal Rescue Ireland found that the water in its local river, in the Ounavarra catchment, was in poor condition. The team decided to begin on land.',
          'Trees on the banks give shade and keep the water cool. Their roots hold the soil and filter what runs off the fields.',
        ],
        photo: { src: courtownPlanting, alt: 'Volunteers planting on a field next to a Seal Rescue Ireland flag' },
      },
      {
        heading: 'Everyone along the river',
        paragraphs: [
          'The team works with farmers, fisheries, landowners, foresters and community groups. In the cold months from 2019 to 2022 they planted 9,799 native trees. Many are now more than three metres tall.',
        ],
      },
      {
        heading: 'What they record in TreeMapper',
        paragraphs: [
          'From January 2021 to March 2023 the team mapped 25 planting areas with more than 13,000 trees. The 24 species include hawthorn, alder, hazel and oak.',
          'They also measured 63 sample trees, so they can check later how each area is doing.',
        ],
      },
      {
        heading: 'What comes next',
        paragraphs: ['The goal is 25,000 native trees. More than 22,000 have been planted so far.'],
      },
    ],
    projectUrl: projectUrl('courtown-harbour-restoration'),
    toConfirm: [
      'Seal Rescue Ireland has read the story and agrees to it.',
      'Whether the water in the river has changed since, with a source.',
      'A quote from someone in the team, with their consent.',
    ],
  },
];

export const VISIBLE_STORIES = STORIES.filter(story => IS_PREVIEW || story.status === 'published');

export const getStory = (slug: string) => VISIBLE_STORIES.find(story => story.slug === slug);
