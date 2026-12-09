// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: MIT-0
/**
 * Prompt Manager Module
 *
 * Handles all user interactions using @clack/prompts. Every prompt goes
 * through ask(), which ends the run on Ctrl-C and when input is closed, and
 * lets the process exit once no prompt is waiting.
 */

import {
    select,
    multiselect,
    groupMultiselect,
    confirm,
    isCancel,
} from '@clack/prompts';
import { getAgentChoices, getSkillsDir } from './agentConfig.js';
import {
    SKILL_CATEGORIES,
    resolveSkillsFromCategories,
    resolveAllSkills,
} from './skillDiscovery.js';
import { stripControlCharacters } from './terminalText.js';
import { info, warn, rail, muted, afterPrompt } from './ui.js';

/** Thrown when a prompt is cancelled with Ctrl-C or Escape. */
export class PromptCancelledError extends Error {
    constructor() {
        super('Installation cancelled.');
        this.name = 'PromptCancelledError';
    }
}

/** Thrown when input ends while a prompt is waiting for an answer. */
export class NoInputError extends Error {
    constructor(message) {
        super(
            `No input for the prompt "${message}": the installer needs a terminal to ask. ` +
                'To run it without one, pass --yes with --scope, --agent and --method (and --skills to choose skills).'
        );
        this.name = 'NoInputError';
    }
}

/**
 * Runs one clack prompt. stdin holds the process open only while a prompt
 * waits: clack leaves a piped stdin referenced after it closes, which would
 * keep a finished run alive. Input that ends mid-prompt (a closed pipe,
 * `< /dev/null`) would otherwise leave clack waiting for ever, so it is an
 * error.
 *
 * @template T
 * @param {(options: object) => Promise<T | symbol>} prompt - A clack prompt
 * @param {object} options - Its options; `message` names it in errors
 * @returns {Promise<T>}
 */
async function ask(prompt, options) {
    const stdin = process.stdin;
    stdin.ref?.();
    let onEnd;
    const ended = new Promise((resolve) => {
        onEnd = () => resolve(NO_INPUT);
        stdin.once('end', onEnd);
    });
    try {
        const value = await Promise.race([
            stdin.readableEnded ? NO_INPUT : prompt(options),
            ended,
        ]);
        if (value === NO_INPUT) throw new NoInputError(options.message);
        if (isCancel(value)) throw new PromptCancelledError();
        return value;
    } finally {
        stdin.off('end', onEnd);
        stdin.unref?.();
        afterPrompt();
    }
}
const NO_INPUT = Symbol('no input');

/** `values` in the order of `order` (clack returns them as they were checked). */
function inOrder(values, order) {
    return order.filter((value) => values.includes(value));
}

/**
 * Prints the context notes shown above a prompt, each marked with ℹ on the
 * rail so they don't read as options.
 * @param {string[]} notes
 */
function printNotes(notes) {
    for (const note of notes) info(note);
}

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
        printNotes([
            Object.hasOwn(RECORD_NAMES, from)
                ? `From ${RECORD_NAMES[from]}: ${names} (pre-selected)`
                : `From previous install: ${names} (pre-selected from version manifest)`,
        ]);
    }

    const choices = getAgentChoices(preSelected);
    const agents = await ask(multiselect, {
        message: 'Select the agents to install skills for:',
        options: choices.map(({ value, label, hint }) => ({
            value,
            label,
            hint,
        })),
        initialValues: choices.filter((c) => c.checked).map((c) => c.value),
        required: true,
    });
    return inOrder(
        agents,
        choices.map((c) => c.value)
    );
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

    const notes = [];
    if (existing.localInstall) {
        notes.push(
            'This folder already has a local LaunchBridge install, so Local is the default.'
        );
    }
    if (existing.globalInstall) {
        notes.push('A global LaunchBridge install exists.');
    }
    printNotes(notes);

    return ask(select, {
        message: 'Install the skills globally or into this repository?',
        initialValue: defaultScope(existing),
        options: [
            {
                value: 'global',
                label: `Global${existing.localInstall ? '' : ' (Recommended)'}`,
                hint: `every project; installs to ${globalDir}`,
            },
            {
                value: 'local',
                label: 'Local',
                hint: `this repository only; installs to ${localDir}`,
            },
        ],
    });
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
    return ask(select, {
        message: 'Select the installation method:',
        options: [
            {
                value: 'symlink',
                label: 'Symlink (Recommended)',
                hint: 'links each skill folder to the LaunchBridge clone',
            },
            {
                value: 'copy',
                label: 'Copy',
                hint: "copies the skill files into each agent's skills folder",
            },
        ],
    });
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

    printNotes(
        requiredSkillNames.length > 0
            ? [`Always installed: ${requiredSkillNames.join(', ')}`]
            : []
    );
    const installMode = await ask(select, {
        message: 'Which skills would you like to install?',
        options: [
            { value: 'all', label: 'Install all skills' },
            {
                value: 'select',
                label: 'Select skills to install',
                hint: 'choose from the grouped, individual and AI skills',
            },
        ],
    });

    if (installMode === 'all') {
        return resolveAllSkills(categories);
    }

    // Build a set of previously installed skill names for pre-checking
    const previousSkillSet = new Set(previousSkills ?? []);

    // A category is pre-checked if ALL of its skills were previously installed
    const wasPreviouslyInstalled = (category) =>
        previousSkillSet.size > 0 &&
        category.skills.every((s) => previousSkillSet.has(s));

    // Step 2: Show the categories, one section at a time. Section headers
    // can't be selected; each category's description shows while it is
    // highlighted.
    const sections = groupSkillCategories(categories);
    const shown = sections.flatMap((section) => section.categories);
    const selectedCategories = await ask(groupMultiselect, {
        message: 'Select the skills to install:',
        options: Object.fromEntries(
            sections.map((section) => [
                section.title,
                section.categories.map((c) => ({
                    value: c.name,
                    label: c.name,
                    hint: c.description,
                })),
            ])
        ),
        initialValues: shown.filter(wasPreviouslyInstalled).map((c) => c.name),
        selectableGroups: false,
        groupSpacing: 1,
        required: true,
    });

    return resolveSkillsFromCategories(
        inOrder(
            selectedCategories,
            shown.map((c) => c.name)
        ),
        categories
    );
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
    return ask(confirm, {
        message: 'Proceed with installation?',
        initialValue: true,
    });
}

/**
 * Prompts the user to apply a previewed LaunchBridge update.
 *
 * Defaults to "no", unlike the install confirmation.
 * @returns {Promise<boolean>}
 */
export async function promptForUpdateConfirmation() {
    return ask(confirm, {
        message: 'Apply this update?',
        initialValue: false,
    });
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
    warn(`Conflict: "${skillName}" already exists at ${where}.`);

    return ask(select, {
        message: `How to handle "${skillName}"?`,
        options: [
            { value: 'overwrite', label: 'Overwrite' },
            { value: 'overwriteAll', label: 'Overwrite all remaining' },
            { value: 'skip', label: 'Skip' },
            { value: 'cancel', label: 'Cancel installation' },
        ],
    });
}

/**
 * Prompts the user to decide what to do with orphaned skill directories.
 * @param {string[]} orphanNames
 * @param {string} targetPath
 * @returns {Promise<{action: 'remove', names: string[]} | {action: 'skip'} | {action: 'cancel'}>}
 */
export async function promptForOrphanResolution(orphanNames, targetPath) {
    warn(
        `Found ${orphanNames.length} orphaned skill director${orphanNames.length === 1 ? 'y' : 'ies'} not in the current skill list:`
    );
    rail(`  Target: ${targetPath}`);
    for (const name of orphanNames) {
        muted(`- ${name}`);
    }

    const resolution = await ask(select, {
        message: 'How to handle previously installed skills?',
        options: [
            { value: 'removeAll', label: 'Remove all' },
            { value: 'reviewEach', label: 'Review each' },
            { value: 'skip', label: 'Skip all — leave as-is' },
            { value: 'cancel', label: 'Cancel installation' },
        ],
    });

    if (resolution === 'cancel') return { action: 'cancel' };
    if (resolution === 'skip') return { action: 'skip' };
    if (resolution === 'removeAll')
        return { action: 'remove', names: [...orphanNames] };

    // reviewEach
    const toRemove = [];
    for (const name of orphanNames) {
        const choice = await ask(select, {
            message: `Remove orphaned directory "${name}"?`,
            options: [
                { value: 'remove', label: 'Remove' },
                { value: 'removeAll', label: 'Remove this and all remaining' },
                { value: 'skip', label: 'Skip' },
                { value: 'skipAll', label: 'Skip this and all remaining' },
            ],
        });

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
