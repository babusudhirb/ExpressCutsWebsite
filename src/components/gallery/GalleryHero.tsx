import { GALLERY_HERO } from "@/data/gallery";
import { WaveHero } from "@/components/ui/WaveHero";

/**
 * The room you walk into. On the Blog and FAQ pages' hero, taller, because here
 * the photograph is the point: it fills the right of the screen with the desk in
 * view, and on phones it leads with the copy beneath it.
 */
export function GalleryHero() {
  return (
    <WaveHero
      tall
      waveClassName="text-ivory"
      eyebrow="Gallery"
      title={[
        "Inside",
        <em key="name" className="font-medium text-champagne-soft">
          Express Cuts.
        </em>,
      ]}
      copy="Men’s Salon · KR Puram · Bengaluru"
      image={{ src: GALLERY_HERO.src, alt: GALLERY_HERO.alt, position: "50% 60%" }}
    >
      <span aria-hidden className="mt-7 block h-px w-12 bg-gold" />
      <p aria-hidden className="mt-3.5 text-[11px] font-semibold uppercase tracking-[0.24em] text-ivory-muted">
        Real space. Real style.
      </p>
    </WaveHero>
  );
}
