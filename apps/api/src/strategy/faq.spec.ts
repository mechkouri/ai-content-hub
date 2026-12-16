import { buildFaqPrompt, cleanFaq, faqBlock, faqSchema } from './faq';
import { pageBrief } from './snippet';

const page = pageBrief(`<html><body><h1>Traçabilité HACCP</h1>
<p>Notez la date et le lot de chaque livraison. Gardez les étiquettes des produits ouverts.</p></body></html>`);
const ok = {
  question: 'Que faut-il noter à chaque livraison ?',
  answer: 'Il faut noter la date et le lot de chaque livraison reçue en cuisine.',
};

describe('questions and answers for a page', () => {
  it('asks for them in the page language, from the page only', () => {
    const p = buildFaqPrompt(page, 'fr', 'traçabilité haccp');
    expect(p.system).toMatch(/French/);
    expect(p.system).toContain('ONLY');
    expect(p.prompt).toContain('People search for: "traçabilité haccp"');
    expect(p.prompt.match(/<\/page_data>/g)).toHaveLength(1);
  });

  it('keeps only real questions with answers that invent nothing', () => {
    const raw = faqSchema.parse({
      faq: [
        ok,
        ok,
        { question: 'Not a question', answer: ok.answer },
        {
          question: 'Combien de temps garder les notes ?',
          answer: 'Gardez-les pendant 5 ans au minimum, dans un classeur.',
        },
        {
          question: 'Y a-t-il un modèle gratuit ?',
          answer: 'Oui, un modèle gratuit est à télécharger sur cette page.',
        },
        { question: 'Et les étiquettes ?', answer: 'Oui.' },
      ],
    });
    expect(cleanFaq(raw, page)).toEqual([ok]);
  });

  it('writes a block that can be pasted safely', () => {
    const block = faqBlock([{ question: 'A <b> & "C" ?', answer: 'x </script><script>y' }]);
    expect(block).toContain('<h2>A &lt;b&gt; &amp; &quot;C&quot; ?</h2>');
    expect(block).toContain('"@type":"FAQPage"');
    expect(block.match(/<\/script>/g)).toHaveLength(1);
  });
});
