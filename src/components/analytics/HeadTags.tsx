/** Google Tag Manager containers. Both are the owner's, and both are meant to be there */
const GTM_MAIN = "GTM-NHZBGTNG";
const GTM_SECOND = "GTM-MJX35N4T";
/** Microsoft Clarity project */
const CLARITY = "1014t3v4mvm";

const gtm = (id: string) => `https://www.googletagmanager.com/gtm.js?id=${id}`;

/* One data layer and one start for both containers: a second `gtag('js')` would run every tag
   that starts with the page once more */
const START = `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());`;

const CLARITY_START = `(function(c,l,a,r,i,t,y){c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);})(window,document,"clarity","script","${CLARITY}");`;

/**
 * The tracking tags of every page, in the <head> of the root layout. The browser runs them once
 * per document; going to another page of the site renders nothing here again.
 *
 * Google Analytics 4 is not set up here: it lives in the first container and counts the page
 * views of such navigation itself. Do not add a GA4 tag or page views by hand, each visit would
 * count twice.
 */
export function HeadTags() {
  return (
    <>
      <script async src={gtm(GTM_MAIN)} />
      <script id="gtm-start" dangerouslySetInnerHTML={{ __html: START }} />
      <script id="clarity-start" dangerouslySetInnerHTML={{ __html: CLARITY_START }} />
      <script async src={gtm(GTM_SECOND)} />
    </>
  );
}
