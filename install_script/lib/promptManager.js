// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: MIT-0
/**
 * Prompt Manager Module
 *
 * Handles all user interactions using Inquirer.js.
 */

import inquirer from 'inquirer';
import chalk from 'chalk';
import { getAgentChoices, getSkillsDir } from './agentConfig.js';
import {
    SKILL_CATEGORIES,
    resolveSkillsFromCategories,
    resolveAllSkills,
} from './skillDiscovery.js';
import { stripControlCharacters } from './terminalText.js';

/** Strips the default '?' prefix from all inquirer prompts */
const p = (question) => ({ prefix: '', ...question });

/**
 * @typedef {import('./agentConfig.js').AgentType} Agent
 * @typedef {'local' | 'global'} Scope
 * @typedef {'symlink' | 'copy'} Method
 * @typedef {'overwrite' | 'overwriteAll' | 'skip' | 'cancel'} ConflictResolution
 * @typedef {'remove' | 'removeAll' | 'skip' | 'skipAll' | 'cancel'} OrphanResolution
 */

/**
 * @typedef {Object} UserSelections
 * @property {Agent[]} agents - Selected agents
 * @property {Scope} scope - Installation scope
 * @property {Method} method - Installation method
 * @property {string} sourcePath - Path to source repository
 * @property {string[]} skills - Selected skill names
 */

/** The install record agents are pre-selected from, as the prompt names it. */
const RECORD_NAMES = {
    local: "this folder's local install",
    global: 'the global install',
};

/**
 * Prompts the user to select agents.
 * If a manifest exists, pre-selects agents from it.
 * The user can always change the selection.
 *
 * @param {string[]|null} manifestAgents - Agents from version_manifest.json, or null if no manifest
 * @param {{ from?: Scope }} [options] - Which install's record they come
 *     from, named in the message
 * @returns {Promise<Agent[]>}
 */
export async function promptForAgents(manifestAgents = null, { from } = {}) {
    const preSelected = manifestAgents ?? [];

    if (preSelected.length > 0) {
        const names = stripControlCharacters(preSelected.join(', '));
        console.log(
            chalk.dim(
                Object.hasOwn(RECORD_NAMES, from)
                    ? `  From ${RECORD_NAMES[from]}: ${names} (pre-selected)`
                    : `  From previous install: ${names} (pre-selected from version manifest)`
            )
        );
    }

    let agents = [];
    while (agents.length === 0) {
        const result = await inquirer.prompt([
            p({
                type: 'checkbox',
                name: 'agents',
                message: 'Select the agents to install skills for:',
                choices: getAgentChoices(preSelected),
                loop: false,
            }),
        ]);
        agents = result.agents;
        if (agents.length === 0) {
            console.log(chalk.yellow('  Please select at least one agent.'));
        }
    }
    return agents;
}

/**
 * The skills folders the agents use for a scope, each once (agents can share
 * one: Codex, Pi and other agents use ~/.agents/skills globally), in the
 * agents' order, joined for a prompt label.
 *
 * @param {Agent[]} agents
 * @param {Scope} scope
 * @param {string} prefix - `~/` for global folders, `./` for local ones
 * @returns {string}
 */
function skillsDirsLabel(agents, scope, prefix) {
    const dirs = [
        ...new Set(agents.map((agent) => getSkillsDir(agent, scope))),
    ];
    return dirs.map((dir) => `${prefix}${dir}`).join(', ');
}

/**
 * The scope used when none is chosen: Local, to update it, when the current
 * folder has a local install; otherwise Global.
 *
 * @param {{ localInstall?: boolean }} [existing] - Whether the current folder
 *     has a local install
 * @returns {Scope}
 */
export function defaultScope({ localInstall = false } = {}) {
    return localInstall ? 'local' : 'global';
}

/**
 * Prompts the user to choose where the skills are installed. Global puts them
 * in each agent's user-level skills folder for every project; Local puts them
 * in the current repository. The default is defaultScope's.
 *
 * @param {Agent[]} [agents] - The selected agents; every one's folder is shown
 *     (Claude Code's when none is given)
 * @param {{ localInstall?: boolean, globalInstall?: boolean }} [existing] - Whether
 *     the current folder has a local install, and whether a global install exists
 * @returns {Promise<Scope>}
 */
export async function promptForScope(agents = [], existing = {}) {
    const shown = agents.length > 0 ? agents : ['claude'];
    const globalDir = skillsDirsLabel(shown, 'global', '~/');
    const localDir = skillsDirsLabel(shown, 'local', './');

    if (existing.localInstall) {
        console.log(
            chalk.dim(
                '  This folder already has a local LaunchBridge install, so Local is the default.'
            )
        );
    }
    if (existing.globalInstall) {
        console.log(chalk.dim('  A global LaunchBridge install exists.'));
    }

    const { scope } = await inquirer.prompt([
        p({
            type: 'select',
            name: 'scope',
            message: 'Install the skills globally or into this repository?',
            default: defaultScope(existing),
            choices: [
                {
                    name: `Global - Skills installed to ${globalDir} and available in every project. The lb-setup skill prepares each project${existing.localInstall ? '' : ' (Recommended)'}`,
                    value: 'global',
                },
                {
                    name: `Local - This repository only (${localDir})`,
                    value: 'local',
                },
            ],
        }),
    ]);
    return scope;
}

/**
 * Why a `--yes` run cannot go on without `--scope`, or null when it can. Only
 * a folder with a local install has a scope a script can take without
 * choosing it: Local, which updates that install. Anywhere else the choice
 * changes which skills Claude Code and Cline run in other repositories, so
 * it is not made for the script.
 *
 * @param {{ scope?: Scope|null, yes?: boolean }} resolvedFlags
 * @param {{ localInstall?: boolean }} [existing] - Whether the current folder
 *     has a local install
 * @returns {string | null}
 */
export function scopeRequiredReason(resolvedFlags, existing = {}) {
    if (resolvedFlags.scope || !resolvedFlags.yes || existing.localInstall) {
        return null;
    }
    return (
        '--yes needs --scope here: this folder has no local install to update. ' +
        "Pass '--scope global' to install the skills for every project (Claude Code " +
        'and Cline then run them in place of a local install of the same skills ' +
        "in other repositories), or '--scope local' to install into this " +
        'repository as earlier versions did.'
    );
}

/**
 * The note shown when Global is chosen where there is no global install yet:
 * the global skills take over from local installs in other repositories.
 *
 * @returns {string}
 */
export function globalPrecedenceNote() {
    return (
        'Claude Code and Cline run a global skill in place of a project skill of ' +
        'the same name, so in your other repositories that have a local ' +
        'LaunchBridge install they will run these global skills, and the global ' +
        'lb-setup refuses to prepare those repositories (Kiro and Roo Code keep ' +
        'running the local ones). See "Both installs in one repository" in the ' +
        'User Guide.'
    );
}

/**
 * The install scope: the `--scope` flag; else, for a `--yes` run in a folder
 * with a local install, Local (see scopeRequiredReason for anywhere else);
 * else the scope prompt, whose default is defaultScope's.
 *
 * @throws {Error} For a `--yes` run without `--scope` where it is required
 * @param {{ scope?: Scope|null, yes?: boolean }} resolvedFlags
 * @param {() => Promise<Scope>} prompt
 * @param {{ localInstall?: boolean }} [existing] - Whether the current folder
 *     has a local install
 * @returns {Promise<Scope>}
 */
export async function resolveScope(resolvedFlags, prompt, existing = {}) {
    if (resolvedFlags.scope) return resolvedFlags.scope;
    const required = scopeRequiredReason(resolvedFlags, existing);
    if (required) throw new Error(required);
    if (resolvedFlags.yes) return defaultScope(existing);
    return prompt();
}

/**
 * Prompts the user to select installation method.
 * @returns {Promise<Method>}
 */
export async function promptForMethod() {
    const { method } = await inquirer.prompt([
        p({
            type: 'select',
            name: 'method',
            message: 'Select the installation method:',
            choices: [
                {
                    name: 'Symlink - Create symbolic links to source skill directories',
                    value: 'symlink',
                },
                {
                    name: 'Copy - Copy all skill files to target directories (Recommended)',
                    value: 'copy',
                },
            ],
        }),
    ]);

    return method;
}

/**
 * Prompts the user to choose between installing all skills or selecting specific ones.
 * If "select", shows the category/individual skill list with previously installed
 * skills pre-checked (from version_manifest.json when available).
 * Required skills (lb-setup) are always included regardless of choice.
 *
 * @param {string[]|null} previousSkills - Skill names from version_manifest.json, or null if no manifest
 * @param {import('./skillDiscovery.js').SkillCategory[]} [categories] - Categories to offer (defaults to SKILL_CATEGORIES)
 * @returns {Promise<string[]>} Array of skill directory names to install
 */
export async function promptForSkillCategories(
    previousSkills = null,
    categories = SKILL_CATEGORIES
) {
    const requiredCategories = categories.filter((c) => c.required);
    const requiredSkillNames = requiredCategories.flatMap((c) => c.skills);

    if (requiredSkillNames.length > 0) {
        console.log(
            chalk.dim(`  Always installed: ${requiredSkillNames.join(', ')}`)
        );
    }
    const { installMode } = await inquirer.prompt([
        p({
            type: 'select',
            name: 'installMode',
            message: 'Which skills would you like to install?',
            choices: [
                { name: 'Install all skills', value: 'all' },
                { name: 'Select skills to install', value: 'select' },
            ],
        }),
    ]);

    if (installMode === 'all') {
        return resolveAllSkills(categories);
    }

    // Build a set of previously installed skill names for pre-checking
    const previousSkillSet = new Set(previousSkills ?? []);

    // A category is pre-checked if ALL of its skills were previously installed
    const wasPreviouslyInstalled = (category) =>
        previousSkillSet.size > 0 &&
        category.skills.every((s) => previousSkillSet.has(s));

    // Step 2: Show the categories, one section at a time
    const choices = groupSkillCategories(categories).flatMap((section) => [
        new inquirer.Separator(`── ${section.title} ──`),
        ...section.categories.map((c) => ({
            name: `${c.name} — ${chalk.dim(c.description)}`,
            value: c.name,
            checked: wasPreviouslyInstalled(c),
        })),
    ]);

    let selectedCategories = [];

    while (selectedCategories.length === 0) {
        const result = await inquirer.prompt([
            p({
                type: 'checkbox',
                name: 'selectedCategories',
                message: 'Select the skills to install:',
                choices,
                loop: false,
            }),
        ]);
        selectedCategories = result.selectedCategories;
        if (selectedCategories.length === 0) {
            console.log(chalk.yellow('  Please select at least one skill.'));
        }
    }

    return resolveSkillsFromCategories(selectedCategories, categories);
}

/**
 * Splits the selectable categories into the sections the skill prompt shows,
 * in order: native grouped skills, native individual skills, then every AI
 * skill bundle (grouped and single-skill) together. Required and hidden
 * categories are never shown; empty sections are left out.
 * @param {import('./skillDiscovery.js').SkillCategory[]} categories
 * @returns {Array<{ title: string, categories: import('./skillDiscovery.js').SkillCategory[] }>}
 */
export function groupSkillCategories(categories) {
    const optional = categories.filter((c) => !c.required && !c.hidden);
    const native = optional.filter((c) => !c.ai);
    const ai = optional.filter((c) => c.ai);
    return [
        {
            title: 'Grouped Skills',
            categories: native.filter((c) => !c.individual),
        },
        {
            title: 'Individual Skills',
            categories: native.filter((c) => c.individual),
        },
        {
            title: 'AI Skills (ai-skills library)',
            categories: [
                ...ai.filter((c) => !c.individual),
                ...ai.filter((c) => c.individual),
            ],
        },
    ].filter((section) => section.categories.length > 0);
}

/**
 * Prompts the user to confirm the installation.
 * @param {string} _summary - Ignored; summary is printed by reporter before this is called
 * @returns {Promise<boolean>}
 */
export async function promptForConfirmation(_summary) {
    const { confirmed } = await inquirer.prompt([
        p({
            type: 'confirm',
            name: 'confirmed',
            message: 'Proceed with installation?',
            default: true,
        }),
    ]);

    return confirmed;
}

/**
 * Prompts the user to apply a previewed LaunchBridge update.
 *
 * Defaults to "no", unlike the install confirmation.
 * @returns {Promise<boolean>}
 */
export async function promptForUpdateConfirmation() {
    const { confirmed } = await inquirer.prompt([
        p({
            type: 'confirm',
            name: 'confirmed',
            message: 'Apply this update?',
            default: false,
        }),
    ]);

    return confirmed;
}

/**
 * Prompts the user to resolve a conflict when a skill already exists.
 * @param {string} skillName - Name of the conflicting skill
 * @param {string} [targetPath] - The existing folder, named in the message
 *     (with several agents selected, the skill name alone doesn't say which)
 * @returns {Promise<ConflictResolution>}
 */
export async function promptForConflictResolution(skillName, targetPath) {
    const where = targetPath
        ? stripControlCharacters(targetPath)
        : 'the target location';
    console.log(
        chalk.yellow(`\n  Conflict: "${skillName}" already exists at ${where}.`)
    );

    const { resolution } = await inquirer.prompt([
        p({
            type: 'select',
            name: 'resolution',
            message: `How to handle "${skillName}"?`,
            choices: [
                { name: 'Overwrite', value: 'overwrite' },
                { name: 'Overwrite all remaining', value: 'overwriteAll' },
                { name: 'Skip', value: 'skip' },
                { name: 'Cancel installation', value: 'cancel' },
            ],
        }),
    ]);

    return resolution;
}

/**
 * Prompts the user to decide what to do with orphaned skill directories.
 * @param {string[]} orphanNames
 * @param {string} targetPath
 * @returns {Promise<{action: 'remove', names: string[]} | {action: 'skip'} | {action: 'cancel'}>}
 */
export async function promptForOrphanResolution(orphanNames, targetPath) {
    console.log(
        chalk.yellow(
            `\n  Found ${orphanNames.length} orphaned skill director${orphanNames.length === 1 ? 'y' : 'ies'} not in the current skill list:`
        )
    );
    console.log(chalk.dim(`  Target: ${targetPath}`));
    for (const name of orphanNames) {
        console.log(chalk.dim(`    - ${name}`));
    }

    const { resolution } = await inquirer.prompt([
        p({
            type: 'select',
            name: 'resolution',
            message: 'How to handle previously installed skills?',
            choices: [
                { name: 'Remove all', value: 'removeAll' },
                { name: 'Review each', value: 'reviewEach' },
                { name: 'Skip all — leave as-is', value: 'skip' },
                { name: 'Cancel installation', value: 'cancel' },
            ],
        }),
    ]);

    if (resolution === 'cancel') return { action: 'cancel' };
    if (resolution === 'skip') return { action: 'skip' };
    if (resolution === 'removeAll')
        return { action: 'remove', names: [...orphanNames] };

    // reviewEach
    const toRemove = [];
    for (const name of orphanNames) {
        const { choice } = await inquirer.prompt([
            p({
                type: 'select',
                name: 'choice',
                message: `Remove orphaned directory "${name}"?`,
                choices: [
                    { name: 'Remove', value: 'remove' },
                    {
                        name: 'Remove this and all remaining',
                        value: 'removeAll',
                    },
                    { name: 'Skip', value: 'skip' },
                    { name: 'Skip this and all remaining', value: 'skipAll' },
                ],
            }),
        ]);

        if (choice === 'remove') {
            toRemove.push(name);
        } else if (choice === 'removeAll') {
            toRemove.push(
                name,
                ...orphanNames.slice(orphanNames.indexOf(name) + 1)
            );
            break;
        } else if (choice === 'skipAll') {
            break;
        }
    }

    return { action: 'remove', names: toRemove };
}
