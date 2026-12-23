import type { StaticImageData } from 'next/image';
import courtown from '@/assets/product-projects/courtown.jpg';
import donana from '@/assets/product-projects/donana.jpg';
import elSilencio from '@/assets/product-projects/el-silencio.jpg';
import ferncliffe from '@/assets/product-projects/ferncliffe.jpg';
import kenyaCoast from '@/assets/product-projects/kenya-coast.jpg';
import mountBamboutos from '@/assets/product-projects/mount-bamboutos.jpg';
import plantForGhana from '@/assets/product-projects/plant-for-ghana.jpg';
import rewildSicily from '@/assets/product-projects/rewild-sicily.jpg';
import treesForWater from '@/assets/product-projects/trees-for-water.jpg';
import yucatan from '@/assets/product-projects/yucatan.jpg';

export interface ProjectStory {
  name: string;
  country: string;
  headline: string;
  text: string;
  photo: StaticImageData;
  alt: string;
  /** Keeps the subject in frame, clear of the text at the bottom. */
  photoClassName?: string;
}

/**
 * Ten public platform projects that record their work in TreeMapper.
 *
 * Every claim comes from the project's own description on
 * web.plant-for-the-planet.org, except the counts for Trees for Water
 * and Ferncliffe, which are their published TreeMapper records. Check both
 * before changing a number.
 */
export const PROJECT_STORIES: ProjectStory[] = [
  {
    name: 'Plant-for-Ghana',
    country: 'Ghana',
    headline: 'Native forest and farm trees, side by side.',
    text: 'It began with the Bampewa community. Now cocoa farmers in the Ashanti Region add native trees to their farms too.',
    photo: plantForGhana,
    alt: 'A smiling woman holding up a tree seedling in each hand in a green field',
    photoClassName: 'object-[50%_20%]',
  },
  {
    name: 'Trees for Water',
    country: 'Indonesia',
    headline: '3,400+ trees, each with its own GPS point and height.',
    text: 'The goal: bring 50 to 70 hectares of worn-out land in Sumbawa back to life in ten years, with young Eco Heroes learning along the way.',
    photo: treesForWater,
    alt: 'Bright green leaves of a young tree growing in dark soil',
  },
  {
    name: 'Doñana Restoration',
    country: 'Spain',
    headline: 'After the 2017 fire, the forest gets a second start.',
    text: 'Close to 10,000 hectares burned around a key stop for millions of birds flying between Africa and Europe. Phase one covers 431 hectares.',
    photo: donana,
    alt: 'Three deer standing behind a pine trunk at dusk',
  },
  {
    name: 'El Silencio Natural Reserve',
    country: 'Colombia',
    headline: '20 women lead the return of this forest.',
    text: 'They run the nursery, manage the money and plant trees on old cattle pastures. They care for the trees “as their own children”.',
    photo: elSilencio,
    alt: 'A woman walking under tall trees near a river, carrying a seedling',
  },
  {
    name: 'Yucatán Restoration',
    country: 'Mexico',
    headline: 'Up to 28,000 trees planted in a single day.',
    text: 'Old farms and cattle ranches next to the Calakmul Biosphere Reserve are turning back into forest, with up to 51 native tree species.',
    photo: yucatan,
    alt: 'A young tree with bright leaves in the sun, with low green plants around it',
  },
  {
    name: 'Courtown Watershed',
    country: 'Ireland',
    headline: 'One river, and a goal of 25,000 native trees.',
    text: 'It started with poor water quality in the local river. Now farmers, fisheries and community groups work together to bring it back.',
    photo: courtown,
    alt: 'A man digging a planting hole in long grass at sunset',
  },
  {
    name: 'Coastal Ecosystems Reforestation',
    country: 'Kenya',
    headline: 'One million trees is the goal.',
    text: 'Healthy forest and a steady income go together here, so farmers also grow small woodlots on their own land.',
    photo: kenyaCoast,
    alt: 'People planting mangrove seedlings in the mud, with rows of young mangroves in front',
  },
  {
    name: 'Ferncliffe Forest Wilding',
    country: 'South Africa',
    headline: '55 species, mapped one tree at a time.',
    text: 'The team calls itself the “Slow Food” of restoration: clear invasive plants step by step, then care for each young tree.',
    photo: ferncliffe,
    alt: 'A man pulling down bamboo next to a large old tree',
  },
  {
    name: 'Birds, Bats & Butterflies',
    country: 'Italy',
    headline: 'Making room for wildlife after the fires.',
    text: 'Wildfires hit the Madonie area of Sicily in 2023. Around 70 hectares next to the nature park are now being restored.',
    photo: rewildSicily,
    alt: 'Four people talking next to a project sign on a dry hillside',
  },
  {
    name: 'Mount Bamboutos Initiative',
    country: 'Cameroon',
    headline: 'A whole mountain landscape to restore.',
    text: 'The plan: 15 million trees across 35,000 hectares, so that more than 30,000 people can live well from healthy land.',
    photo: mountBamboutos,
    alt: 'Bare hills above a green valley with a few scattered trees',
  },
];
