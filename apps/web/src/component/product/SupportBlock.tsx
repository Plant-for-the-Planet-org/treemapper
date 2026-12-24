import Image from 'next/image';
import friendOfTreeMapper from '@/assets/product-friend-of-treemapper.png';
import forestWorker from '@/assets/product-support-forest.jpg';
import { ctaPrimary } from './primitives';

/** TODO: this is the test site of the fundraisers app. Use the final address before the page goes public. */
const FUNDRAISER_URL = 'https://fundraisers-wip.vercel.app/raise/be-a-friend-of-treemapper';

/**
 * Giving happens on the fundraiser page. This section shows its cover picture
 * and leads there, so amounts and payment stay in one place. The text follows
 * the fundraiser's own and does not say what a gift pays for: that is for the
 * fundraiser page to say.
 */
export function SupportBlock() {
  return (
    <section className="relative isolate overflow-hidden bg-[#0d1a10] px-5 py-14 sm:px-8 md:px-14 md:py-[72px]">
      {/* On a phone the text covers the photo, so it shows the leaves at the side and not the person. */}
      {/* Wider than the section on a desktop, which moves the face into the gap between the text and the card. */}
      <div className="absolute inset-y-0 left-0 -z-10 w-full lg:w-[107%]">
        <Image
          src={forestWorker}
          alt=""
          fill
          sizes="107vw"
          placeholder="blur"
          className="object-cover object-[12%_50%] lg:object-[50%_35%]"
        />
      </div>
      <div className="absolute inset-0 -z-10 bg-black/60 lg:bg-transparent lg:bg-linear-to-r lg:from-black/85 lg:from-20% lg:via-black/55 lg:via-40% lg:to-transparent lg:to-56%" />

      <div className="mx-auto grid max-w-[1168px] items-center gap-10 lg:grid-cols-[1fr_400px] lg:gap-16">
        <div className="max-w-[460px] lg:max-w-[410px]">
          <h2 className="mb-4 text-pretty text-[28px] leading-[1.15] font-extrabold tracking-[-.8px] text-white sm:text-4xl">
            Every tree has a story. <span className="block">Help us keep it.</span>
          </h2>
          <p className="mb-3.5 text-base leading-[1.7] text-white">
            Behind every tree is a person who walked there, dug the hole and hoped for rain. TreeMapper keeps a record
            of that work, so the world can see it.
          </p>
          <p className="text-base leading-[1.7] text-white">
            The people who plant should not have to pay for that. Friends of TreeMapper keep it free for non-profits,
            small teams and ForestCloud projects.
          </p>
        </div>

        {/* The card has the colour of the picture, so the two read as one poster. */}
        <div className="relative mx-auto w-full max-w-[400px] rounded-[16px] bg-[#e7f7ee] px-6 pb-7 text-center shadow-[0_8px_30px_rgba(0,0,0,.35)] transition-shadow hover:shadow-[0_10px_40px_rgba(0,0,0,.55)] lg:mr-0">
          <Image
            src={friendOfTreeMapper}
            alt="Be a friend of TreeMapper. TreeMapper is free. Friends keep it that way."
            sizes="(min-width: 640px) 352px, 90vw"
            className="mx-auto w-full"
          />
          {/* `after` stretches the link over the card, so the picture can be clicked too. */}
          <a
            href={FUNDRAISER_URL}
            target="_blank"
            rel="noopener noreferrer"
            className={ctaPrimary('w-full after:absolute after:inset-0 after:rounded-[16px]')}
          >
            Become a friend
          </a>
          <p className="mt-3.5 text-[14px] leading-[1.5] font-semibold text-tm-ink">Once, monthly or yearly. You choose.</p>
          <p className="mt-1 text-[13px] leading-[1.5] text-tm-body">Tax deductible in Germany.</p>
        </div>
      </div>

      <p className="mt-8 text-right text-[11px] text-white/80 lg:absolute lg:right-4 lg:bottom-3 lg:mt-0">
        Photo: Plant-for-the-Planet
      </p>
    </section>
  );
}
