import { Link } from 'react-router-dom';
import { useRef } from 'react';
import { SoldOutTile } from '../components/Blocks';
import { Logo } from '../components/Logo';
import { Reveal } from '../components/Reveal';
import { entryStake, inrWords } from '../data';
import { useEstates } from '../lib/estates';

const howSteps = [
  {
    title: 'Pick',
    line: 'Explore our curated portfolio of luxury farm villas and weekend retreats in serene, handpicked destinations. Our dedicated team helps you find the getaway that best fits your lifestyle, and you simply decide how many fractional shares you’d like to own.',
    icon: (
      <svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M9 11.5V5.5a1.5 1.5 0 0 1 3 0v5m0-2a1.5 1.5 0 0 1 3 0v2m0-1a1.5 1.5 0 0 1 3 0v4c0 3-2 5.5-5 5.5-2.2 0-3.4-1-4.8-3.4L4.6 9.9a1.6 1.6 0 0 1 2.6-1.8L9 10.5" />
      </svg>
    ),
  },
  {
    title: 'Co-Own',
    line: 'Own With Complete Peace of Mind We create a dedicated Special Purpose Vehicle (SPV) for every home, where each co-owner holds proportional equity as a legal shareholder. Together, the co-owners enjoy 100% ownership of the property backed by transparent governance and real asset security.',
    icon: (
      <svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3 11.5 12 4l9 7.5" />
        <path d="M5.5 10.5V20h13v-9.5" />
        <circle cx="12" cy="14.5" r="1.6" />
        <path d="M12 16.1v1.4" />
      </svg>
    ),
  },
  {
    title: 'Enjoy',
    line: 'We take care of everything furnishing, daily maintenance, repairs, and utilities leaving you free to just show up and relax. Backed by modern tech, tracking your invested capital, property financials, and returns has never been simpler or more transparent.',
    icon: (
      <svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 17v-6a2 2 0 0 1 4 0" />
        <path d="M12 17V7a2 2 0 0 1 4 0v10" />
        <path d="M2 17h20" />
        <path d="M18 4.5 19 7l2.5 1-2.5 1-1 2.5L17 9l-2.5-1L17 7" />
      </svg>
    ),
  },
];

export function Home() {
  const trackRef = useRef<HTMLDivElement>(null);
  const { estates, soldOut } = useEstates();
  const slideTrack = (dir: 1 | -1) => {
    const track = trackRef.current;
    if (!track) return;
    track.scrollBy({ left: dir * track.clientWidth * 0.8, behavior: 'smooth' });
  };

  return (
    <>
      <section className="hero">
        <img
          className="hero__bg"
          src="/plot-photos/property2/1.jpeg"
          alt="A-frame second home among trees at dusk"
          width="1672"
          height="941"
        />
        <div className="hero__scrim" aria-hidden="true" />
        <div className="container hero__brand">
          <Logo tone="light" />
        </div>
        <div className="container hero__inner">
          <div className="hero__copy">
            <h1>
              <span className="line">
                <span>Co-Own Your Dream Second Home</span>
              </span>
            </h1>
            <p className="hero__note">Fractions of a verified Indian second home.</p>
            <div className="hero__actions">
              <Link className="btn btn--light" to="/explore">
                Get Started
              </Link>
            </div>
          </div>
        </div>
      </section>

      <section className="section collection" aria-labelledby="collection-title">
        <div className="container">
          <Reveal className="home-head">
            <div>
              <h2 className="h2" id="collection-title">
                Featured properties
              </h2>
            </div>
            <p className="body home-head__intro">
              Second homes worth owning a share of.
            </p>
          </Reveal>

          <Reveal delay={1}>
            <div className="feat-slider">
              <div className="feat-track" ref={trackRef}>
                {estates.map((estate) => {
                  const entry = entryStake(estate);
                  return (
                    <div className="feat-slide" key={estate.slug}>
                      <Link className="collection__card" to={`/estates/${estate.slug}`}>
                        <span className="collection__media">
                          <img src={estate.image} alt={estate.imageAlt} loading="lazy" width="1200" height="800" />
                        </span>
                        <span className="collection__body">
                          <span className="collection__name">{estate.name}</span>
                          <span className="collection__place">{estate.shortName}</span>
                          <span className="collection__mood">{estate.mood}</span>
                          <span className="collection__price">
                            {entry ? `From ${inrWords(entry.price)} · ${entry.label}` : 'Register interest'}
                          </span>
                        </span>
                      </Link>
                    </div>
                  );
                })}
                {soldOut.map((p) => (
                  <div className="feat-slide" key={p.slug}>
                    <SoldOutTile
                      to={`/estates/${p.slug}`}
                      src={p.image}
                      alt={`${p.name}, ${p.place} - sold out`}
                      name={p.name}
                      place={`${p.place}, India`}
                      blurb={p.summary}
                    />
                  </div>
                ))}
              </div>
              <div className="feat-nav">
                <button type="button" className="feat-arrow" onClick={() => slideTrack(-1)} aria-label="Earlier properties">
                  ‹
                </button>
                <button type="button" className="feat-arrow" onClick={() => slideTrack(1)} aria-label="Later properties">
                  ›
                </button>
              </div>
            </div>
          </Reveal>

          <Reveal className="home-link" delay={1}>
            <Link className="text-link" to="/explore">
              All second homes
            </Link>
          </Reveal>
        </div>
      </section>

      <section className="section home-how" aria-labelledby="how-title">
        <div className="container">
          <Reveal className="home-how__head">
            <p className="eyebrow">The Green Lakes way</p>{/* taste-skill-ignore: Pacaso-style section label */}
            <h2 className="h2" id="how-title">
              How it works
            </h2>
          </Reveal>

          <div className="how-cards">
            {howSteps.map((step, i) => (
              <Reveal as="article" className="how-card" key={step.title} delay={(i % 3) as 0 | 1 | 2}>
                <span className="how-card__icon">{step.icon}</span>
                <h3>{step.title}</h3>
                <p>{step.line}</p>
              </Reveal>
            ))}
          </div>

          <Reveal className="how-cta" delay={1}>
            <Link className="btn btn--gold" to="/contact">
              Get Started
            </Link>
          </Reveal>
        </div>
      </section>

      <section className="section difference" aria-labelledby="difference-title">
        <div className="container difference__grid">
          <Reveal>
            <img
              src="/plot-photos/property1/1.jpeg"
              alt="Farm villa with pool and lawns"
              loading="lazy"
              width="1200"
              height="1500"
            />
          </Reveal>
          <Reveal delay={1}>
            <p className="eyebrow">The Green Lakes difference</p>{/* taste-skill-ignore: Pacaso-style section label */}
            <h2 className="h2" id="difference-title">
              The life you imagined
            </h2>
            <p className="body">
              Some mornings, you wake up somewhere else. The kettle is on. The veranda is still cool. The trees have
              names now, because you learned them.
            </p>
            <p className="body">
              A second home is not an investment first. It is the place your family comes back to, year after year,
              until it stops feeling borrowed.
            </p>
            <p className="body">
              Owning that alone asks for everything at once: the whole cheque, the paperwork, the upkeep, the weekends
              you meant to spend here. Sharing it asks only for a share. The rest of your life stays yours.
            </p>
            <p className="body">
              You are not buying a fenced-off parcel. You hold a fraction of the company that owns the whole second
              home. We look after the title, the survey, the caretaker and the accounts. You look after the people you
              bring with you.
            </p>
          </Reveal>
        </div>
      </section>

      <section className="fraction-band" aria-labelledby="fraction-title">
        <div className="container">
          <Reveal className="fraction-band__inner">
            <h2 className="h2" id="fraction-title">
              What is fractionalisation.
            </h2>
            <p className="body">
              One second home sits in one company. That company is split into equal fractions. You buy a fraction and
              own a share of the whole place. The land stays whole. Only the ownership divides.
            </p>
            <p style={{ marginTop: 18 }}>
              <Link className="text-link" to="/tokenisation">
                How tokens record it
              </Link>
            </p>
          </Reveal>
        </div>
      </section>

      <section className="closing closing--plain" aria-labelledby="closing-title">
        <div className="container closing__inner">
          <Reveal className="closing__copy">
            <p className="eyebrow closing__eyebrow">Payment methods accepted</p>{/* taste-skill-ignore: Pacaso-style section label */}
            <h2 className="h2" id="closing-title">
              Pay your way.
            </h2>
            <p className="closing__sub">UPI, cards and netbanking. Collected over secure escrow.</p>
            <ul className="pay-badges" aria-label="Payment methods accepted">
              <li className="pay-big">
                <img src="/logos/Visa%20Logo.png" alt="Verified by Visa" loading="lazy" width="160" height="80" />
              </li>
              <li>
                <img src="/logos/MasterCard%20logo.png" alt="Mastercard" loading="lazy" width="120" height="60" />
              </li>
              <li className="pay-big">
                <img src="/logos/UPI%20logo.png" alt="UPI" loading="lazy" width="160" height="80" />
              </li>
              <li>
                <img src="/logos/Rupay%20Logo.png" alt="RuPay" loading="lazy" width="120" height="60" />
              </li>
              <li>
                <img src="/logos/Paypal%20Logo.png" alt="PayPal" loading="lazy" width="120" height="60" />
              </li>
            </ul>
          </Reveal>
        </div>
      </section>
    </>
  );
}

