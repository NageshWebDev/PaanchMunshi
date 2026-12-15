import type { ProfileData, TailoredResume } from "@/lib/schemas";

function corpusOf(profile: ProfileData) {
  return JSON.stringify(profile).toLowerCase();
}

function companiesOf(profile: ProfileData) {
  return profile.experience
    .map((job) => job.company.trim().toLowerCase())
    .filter(Boolean);
}

function dedupe(flags: TailoredResume["flaggedClaims"]) {
  const seen = new Set<string>();
  return flags.filter((flag) => {
    const key = `${flag.claim}::${flag.reason}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * Flags employers, tools, and numbers that are not in the saved profile.
 * Does not rewrite the resume; the user reviews flags before export.
 */
export function auditTailoredResume(
  profile: ProfileData,
  resume: TailoredResume,
): TailoredResume {
  const corpus = corpusOf(profile);
  const companies = companiesOf(profile);
  const flags = [...resume.flaggedClaims];

  for (const job of resume.experience) {
    const company = job.company.trim().toLowerCase();
    const known = companies.some(
      (saved) => company === saved || company.includes(saved) || saved.includes(company),
    );
    if (company && !known) {
      flags.push({
        claim: `${job.title} at ${job.company}`,
        reason: "This employer is not in the profile.",
      });
    }

    for (const bullet of job.bullets) {
      if (bullet.includes("[ADD NUMBER]")) continue;
      const numbers = bullet.match(/\d[\d,.]*%?/g) ?? [];
      for (const number of numbers) {
        const bare = number.replace(/,/g, "");
        if (!corpus.includes(number.toLowerCase()) && !corpus.includes(bare.toLowerCase())) {
          flags.push({
            claim: bullet,
            reason: `The number ${number} is not in the profile. Replace it with [ADD NUMBER].`,
          });
        }
      }
    }
  }

  const profileSkills = new Set(profile.skills.map((skill) => skill.toLowerCase()));
  for (const skill of resume.skills) {
    if (!profileSkills.has(skill.toLowerCase()) && !corpus.includes(skill.toLowerCase())) {
      flags.push({
        claim: skill,
        reason: `${skill} is not listed on the profile.`,
      });
    }
  }

  return { ...resume, flaggedClaims: dedupe(flags) };
}
