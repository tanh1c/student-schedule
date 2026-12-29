import { OTHER_BLOCKS, normalizeName } from "./courseGroups.js";

const isObject = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const findDuplicate = (values) =>
  values.find((value, index) => values.indexOf(value) !== index);

/**
 * Validate one major's grouping rules. Runs at build time (see vite.config.js)
 * so that a typo in a YAML file fails the build instead of misplacing courses.
 */
export function validateCourseGroupRules(rules, filePath) {
  const check = (condition, message) => {
    if (!condition) throw new Error(`Invalid course group rules in ${filePath}: ${message}`);
  };
  const checkKeys = (value, allowed, path) => {
    check(isObject(value), `${path} must be a mapping`);
    const unknown = Object.keys(value).find((key) => !allowed.includes(key));
    check(!unknown, `unknown key "${unknown}" in ${path}`);
  };
  const checkStrings = (value, path) =>
    check(
      Array.isArray(value) &&
        value.length > 0 &&
        value.every((entry) => typeof entry === "string" && entry.trim()),
      `${path} must be a non-empty list of strings`
    );

  checkKeys(rules, ["match", "blockOrder", "split"], "the file");
  checkKeys(rules.match, ["majorNames", "identifyingCourses"], "match");
  checkStrings(rules.match.majorNames, "match.majorNames");
  if (rules.match.identifyingCourses !== undefined) {
    checkStrings(rules.match.identifyingCourses, "match.identifyingCourses");
  }

  checkStrings(rules.blockOrder, "blockOrder");
  const blocks = rules.blockOrder.map(normalizeName);
  const duplicateBlock = findDuplicate(blocks);
  check(!duplicateBlock, `"${duplicateBlock}" appears twice in blockOrder`);
  check(blocks.includes(OTHER_BLOCKS), `blockOrder must contain "${OTHER_BLOCKS}"`);

  if (rules.split === undefined) return;
  check(isObject(rules.split), "split must be a mapping");

  Object.entries(rules.split).forEach(([block, groups]) => {
    const path = `split."${block}"`;
    check(blocks.includes(normalizeName(block)), `${path} is not listed in blockOrder`);
    check(Array.isArray(groups), `${path} must be a list of groups`);

    groups.forEach((group) => {
      checkKeys(group, ["name", "courses", "rest"], `${path} group`);
      checkStrings([group.name], `${path} group name`);
      check(
        group.rest === undefined || group.rest === true,
        `${path} group "${group.name}": rest must be true or omitted`
      );
      check(
        Boolean(group.rest) !== (group.courses !== undefined),
        `${path} group "${group.name}" needs either courses or rest`
      );
      if (!group.rest) checkStrings(group.courses, `${path} group "${group.name}" courses`);
    });

    check(
      groups.filter((group) => group.rest).length === 1,
      `${path} needs exactly one group with "rest: true"`
    );
    const duplicateName = findDuplicate(groups.map((group) => group.name));
    check(!duplicateName, `${path} has two groups named "${duplicateName}"`);
    const duplicateCourse = findDuplicate(groups.flatMap((group) => group.courses ?? []));
    check(!duplicateCourse, `${path} lists ${duplicateCourse} more than once`);
  });
}
