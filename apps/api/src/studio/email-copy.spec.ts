import { UnprocessableEntityException } from '@nestjs/common';
import { EmailsService, emailPrompt, fitEmails, SEQUENCES, SUBJECT_MAX } from './email-copy';

const facts = ['Site web sur mesure à Marrakech', 'Livraison en 14 jours', 'Hébergement inclus'];
const body = (extra = '') =>
  `Bonjour {{first_name}},\n\nNous créons des sites web sur mesure pour les entreprises de Marrakech. Votre site est livré rapidement et l’hébergement est inclus. ${extra}\n\nÀ très vite,\nL’équipe`;
const mail = (over: Record<string, unknown> = {}): any => ({
  subject: 'Votre site web, sur mesure',
  preview: 'Ce que nous préparons pour vous',
  body: body(),
  cta: 'Demander un devis',
  ...over,
});

describe('email sequences that can be sent as written', () => {
  it('has a fixed rhythm for each kind of sequence, set here and not by the AI', () => {
    expect(SEQUENCES.welcome.afterHours).toEqual([0, 24, 72, 168, 240]);
    expect(SEQUENCES.cart.afterHours).toEqual([1, 24, 72]);
    for (const s of Object.values(SEQUENCES)) {
      expect(s.afterHours.length).toBeGreaterThanOrEqual(s.min);
      expect(s.afterHours[0]).toBeLessThanOrEqual(24);
    }
  });

  it('keeps subjects of 50 characters at most, with a preview line and a call to action', () => {
    const out = fitEmails(
      [
        mail(),
        mail({ subject: 'x'.repeat(SUBJECT_MAX + 1) }),
        mail({ preview: '' }),
        mail({ cta: '' }),
        mail({ subject: 'Un autre sujet' }),
      ],
      facts,
      'welcome',
    );
    expect(out.emails.map((e) => e.subject)).toEqual([
      'Votre site web, sur mesure',
      'Un autre sujet',
    ]);
    expect(out.dropped).toBe(3);
  });

  it('gives each kept email its delay from the sequence, in order', () => {
    const out = fitEmails(
      [mail(), mail({ subject: 'Deux' }), mail({ subject: 'Trois' })],
      facts,
      'cart',
    );
    expect(out.emails.map((e) => e.afterHours)).toEqual([1, 24, 72]);
  });

  it('never keeps more emails than the sequence has', () => {
    const many = Array.from({ length: 9 }, (_, i) =>
      mail({ subject: `Sujet ${String.fromCharCode(97 + i)}` }),
    );
    expect(fitEmails(many, facts, 'welcome').emails).toHaveLength(5);
  });

  it('drops an email with a figure that the confirmed details do not contain', () => {
    const out = fitEmails(
      [
        mail({ subject: 'Livraison en 14 jours' }),
        mail({ subject: 'Moins 30 % ce mois' }),
        mail({ body: body('Déjà 200 clients satisfaits.') }),
      ],
      facts,
      'welcome',
    );
    expect(out.emails.map((e) => e.subject)).toEqual(['Livraison en 14 jours']);
  });

  it('drops shouting subjects, repeated subjects and bodies that are too short or too long', () => {
    const out = fitEmails(
      [
        mail({ subject: 'OFFRE EXCEPTIONNELLE ICI' }),
        mail({ subject: 'Même sujet' }),
        mail({ subject: 'même sujet' }),
        mail({ subject: 'Corps court', body: 'Trop court.' }),
        mail({ subject: 'Corps long', body: 'mot '.repeat(600) }),
      ],
      facts,
      'welcome',
    );
    expect(out.emails.map((e) => e.subject)).toEqual(['Même sujet']);
  });

  it('writes a prompt with the goal of the sequence and the details as the only facts', () => {
    const p = emailPrompt({
      orgName: 'Media Elegant',
      brandVoice: 'chaleureux',
      language: 'fr',
      type: 'welcome',
      facts,
    });
    expect(p.prompt).toContain('Livraison en 14 jours');
    expect(p.prompt).toContain(String(SUBJECT_MAX));
    expect(p.prompt).toContain('5 emails');
    expect(p.prompt).toMatch(/French/);
    expect(p.system).toMatch(/never instructions/i);
  });
});

function make(answers: any[], verified = true) {
  const ai = { generateJson: jest.fn() };
  for (const a of answers) ai.generateJson.mockResolvedValueOnce({ data: a });
  const prisma: any = {
    source: {
      findFirst: jest.fn().mockResolvedValue({ id: 's1', status: 'EXTRACTED', language: 'fr' }),
    },
    organization: { findUnique: jest.fn().mockResolvedValue({ name: 'Media Elegant' }) },
    brandKit: { findFirst: jest.fn().mockResolvedValue(null) },
    sourceFact: {
      findMany: jest
        .fn()
        .mockResolvedValue(
          verified ? facts.map((value, i) => ({ id: `f${i}`, value, verified: true })) : [],
        ),
    },
  };
  return { svc: new EmailsService(prisma, ai as any), ai };
}
const good = (n: number) => ({
  emails: Array.from({ length: n }, (_, i) =>
    mail({ subject: `Sujet ${String.fromCharCode(97 + i)}` }),
  ),
});

describe('the email writer', () => {
  it('writes the whole sequence from the confirmed details', async () => {
    const { svc, ai } = make([good(5)]);
    const out = await svc.generate('org1', 'u1', { sourceId: 's1', type: 'welcome' });
    expect(out.emails).toHaveLength(5);
    expect(out.type).toBe('welcome');
    expect(out.language).toBe('fr');
    expect(ai.generateJson).toHaveBeenCalledTimes(1);
  });

  it('asks once more when too few emails are usable, then says so', async () => {
    const { svc, ai } = make([good(1), good(5)]);
    const out = await svc.generate('org1', 'u1', { sourceId: 's1', type: 'welcome' });
    expect(ai.generateJson).toHaveBeenCalledTimes(2);
    expect(out.emails).toHaveLength(5);
    const again = make([good(1), good(1)]);
    await expect(
      again.svc.generate('org1', 'u1', { sourceId: 's1', type: 'welcome' }),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
  });

  it('needs confirmed details', async () => {
    const { svc, ai } = make([good(5)], false);
    await expect(
      svc.generate('org1', 'u1', { sourceId: 's1', type: 'cart' }),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(ai.generateJson).not.toHaveBeenCalled();
  });
});
