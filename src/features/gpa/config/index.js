const modules = import.meta.glob("./*.yml", { eager: true, import: "default" });

export const courseGroupRules = Object.values(modules);
