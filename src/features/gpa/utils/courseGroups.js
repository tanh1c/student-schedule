// Placeholder in `blockOrder` for blocks that are not listed.
export const OTHER_BLOCKS = "*";

// Tolerate differences in case, spacing, dash style and Unicode composition.
export const normalizeName = (name) =>
  String(name ?? "")
    .normalize("NFC")
    .toLowerCase()
    .replace(/\s*[-–—]\s*/g, " - ")
    .replace(/\s+/g, " ")
    .trim();

/** Find the rules for a student's major, or null when none are configured. */
export function findRules(allRules, details, majorName) {
  const major = normalizeName(majorName);

  if (major) {
    return (
      allRules.find(({ match }) =>
        match.majorNames.some((name) => major.includes(normalizeName(name)))
      ) ?? null
    );
  }

  const codes = new Set(details.map((item) => item.mamonhoc));
  return (
    allRules.find(({ match }) =>
      match.identifyingCourses?.some((code) => codes.has(code))
    ) ?? null
  );
}

function getBlockRank(rules, blockName) {
  const order = rules.blockOrder.map(normalizeName);
  const rank = order.indexOf(normalizeName(blockName));
  return rank === -1 ? order.indexOf(OTHER_BLOCKS) : rank;
}

function getSplitGroups(rules, blockName) {
  const key = normalizeName(blockName);
  return Object.entries(rules?.split ?? {}).find(
    ([name]) => normalizeName(name) === key
  )?.[1];
}

function toSubject(item) {
  return {
    code: item.mamonhoc,
    name: item.tenmonhoc,
    credits: item.sotc,
    score: item.diemso,
    grade: item.diemchu,
    passed: item.diemdat === "1",
    isIncomplete: !item.diemso || item.diemso === "--",
  };
}

const parseScore = (item) => {
  const score = parseFloat(item.diemso);
  return Number.isNaN(score) ? -1 : score;
};

/**
 * MyBK can list one course in several blocks (e.g. both "Chuyên ngành" and the
 * free electives). Keep a single entry per course code so it counts only once:
 * the passed one, then the higher score, then the one whose block is listed in
 * the major's rules. Only that last tie-break needs `majorName` and `allRules`,
 * so GPA totals do not depend on them.
 */
export function dedupeCourses(details, majorName, allRules = []) {
  const rules = findRules(allRules, details, majorName);
  const listedBlocks = new Set(rules?.blockOrder.map(normalizeName));
  const isListed = (item) => listedBlocks.has(normalizeName(item.tenkhoikienthuc));
  const isBetter = (a, b) =>
    (Number(a.diemdat === "1") - Number(b.diemdat === "1") ||
      parseScore(a) - parseScore(b) ||
      Number(isListed(a)) - Number(isListed(b))) > 0;

  const kept = new Map();
  details.forEach((item) => {
    const current = kept.get(item.mamonhoc);
    if (!current || isBetter(item, current)) kept.set(item.mamonhoc, item);
  });

  return details.filter(
    (item) => !item.mamonhoc || kept.get(item.mamonhoc) === item
  );
}

/**
 * Group MyBK courses by knowledge block, splitting and ordering the blocks by
 * the rules of the student's major (see ../config). Majors without rules keep
 * the blocks and order returned by MyBK.
 *
 * Split groups carry `parentBlock` and their own `passedCredits`, because
 * MyBK's credit requirement applies to the whole block, not to each group.
 */
export function groupCourses(details, majorName, allRules) {
  const rules = findRules(allRules, details, majorName);
  const groups = {};

  details.forEach((item) => {
    if (!item.mamonhoc) return;

    const blockName = item.tenkhoikienthuc || "Khác";
    const splitGroups = getSplitGroups(rules, blockName);
    const splitGroup =
      splitGroups?.find((group) => group.courses?.includes(item.mamonhoc)) ??
      splitGroups?.find((group) => group.rest);
    const groupName = splitGroup ? `${blockName} - ${splitGroup.name}` : blockName;

    if (!groups[groupName]) {
      groups[groupName] = {
        name: groupName,
        shortName: splitGroup?.name ?? null,
        parentBlock: splitGroup ? blockName : null,
        blockRank: rules ? getBlockRank(rules, blockName) : 0,
        splitRank: splitGroup ? splitGroups.indexOf(splitGroup) : 0,
        creditsRequired: item.tcyeucau || 0,
        creditsEarned: item.tcdat || 0,
        isCompleted: item.hoanthanh === "1",
        passedCredits: 0,
        subjects: [],
      };
    }

    const group = groups[groupName];
    if (group.subjects.some((subject) => subject.code === item.mamonhoc)) return;

    const subject = toSubject(item);
    group.subjects.push(subject);
    if (subject.passed) group.passedCredits += parseFloat(subject.credits) || 0;
  });

  // The sort is stable, so equal ranks keep MyBK's order.
  return Object.fromEntries(
    Object.entries(groups).sort(
      ([, a], [, b]) => a.blockRank - b.blockRank || a.splitRank - b.splitRank
    )
  );
}
