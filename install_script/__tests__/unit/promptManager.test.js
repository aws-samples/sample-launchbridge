// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: MIT-0
/**
 * Unit tests for promptManager module
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import inquirer from 'inquirer';
import {
    promptForAgents,
    defaultScope,
    promptForScope,
    resolveScope,
    scopeRequiredReason,
    globalPrecedenceNote,
    promptForConfirmation,
    promptForConflictResolution,
    groupSkillCategories,
} from '../../lib/promptManager.js';

// Mock inquirer
vi.mock('inquirer');

describe('promptForScope', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.spyOn(console, 'log').mockImplementation(() => {});
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('defaults to Global and lists it first', async () => {
        inquirer.prompt.mockResolvedValueOnce({ scope: 'global' });

        const result = await promptForScope(['claude']);

        expect(result).toBe('global');
        const config = inquirer.prompt.mock.calls[0][0][0];
        expect(config.type).toBe('select');
        expect(config.default).toBe('global');
        expect(config.choices.map((c) => c.value)).toEqual(['global', 'local']);
    });

    it('shows every selected agent’s folder for each scope', async () => {
        inquirer.prompt.mockResolvedValueOnce({ scope: 'local' });

        expect(await promptForScope(['claude', 'codex', 'kiro'])).toBe('local');

        const [globalChoice, localChoice] =
            inquirer.prompt.mock.calls[0][0][0].choices;
        expect(globalChoice.name).toContain(
            '~/.claude/skills, ~/.agents/skills, ~/.kiro/skills'
        );
        expect(localChoice.name).toContain(
            './.claude/skills, ./.codex/skills, ./.kiro/skills'
        );
    });

    it('names a folder agents share once', async () => {
        inquirer.prompt.mockResolvedValueOnce({ scope: 'global' });

        await promptForScope(['codex', 'pi', 'other']);

        const [globalChoice, localChoice] =
            inquirer.prompt.mock.calls[0][0][0].choices;
        expect(globalChoice.name.match(/~\/\.agents\/skills/g)).toHaveLength(1);
        expect(localChoice.name).toContain('./.codex/skills, ./.agents/skills');
        expect(localChoice.name.match(/\.agents\/skills/g)).toHaveLength(1);
    });

    it('shows Claude Code’s folders when no agent is given', async () => {
        inquirer.prompt.mockResolvedValueOnce({ scope: 'global' });

        await promptForScope();

        const [globalChoice] = inquirer.prompt.mock.calls[0][0][0].choices;
        expect(globalChoice.name).toContain('~/.claude/skills');
    });

    it('says when this folder or the home folder already has an install', async () => {
        inquirer.prompt.mockResolvedValueOnce({ scope: 'global' });

        await promptForScope(['kiro'], {
            localInstall: true,
            globalInstall: true,
        });

        const printed = console.log.mock.calls.flat().join('\n');
        expect(printed).toContain('local LaunchBridge install');
        expect(printed).toContain('global LaunchBridge install');
    });

    it('defaults to Local in a folder with a local install, and says so', async () => {
        inquirer.prompt.mockResolvedValueOnce({ scope: 'local' });

        await promptForScope(['claude'], {
            localInstall: true,
            globalInstall: true,
        });

        const config = inquirer.prompt.mock.calls[0][0][0];
        expect(config.default).toBe('local');
        expect(config.choices[0].name).not.toContain('Recommended');
        expect(console.log.mock.calls.flat().join('\n')).toContain(
            'This folder already has a local LaunchBridge install, so Local is the default.'
        );
    });

    it('defaults to Global, recommended, when only a global install exists', async () => {
        inquirer.prompt.mockResolvedValueOnce({ scope: 'global' });

        await promptForScope(['claude'], { globalInstall: true });

        const config = inquirer.prompt.mock.calls[0][0][0];
        expect(config.default).toBe('global');
        expect(config.choices[0].name).toContain('(Recommended)');
    });
});

describe('defaultScope', () => {
    it('is Local in a folder with a local install, and Global elsewhere', () => {
        expect(defaultScope({ localInstall: true })).toBe('local');
        expect(defaultScope({ localInstall: false })).toBe('global');
        expect(defaultScope()).toBe('global');
    });
});

describe('scopeRequiredReason', () => {
    it('requires --scope only for --yes in a folder with no local install', () => {
        expect(scopeRequiredReason({ scope: null, yes: true })).toMatch(
            /--yes needs --scope/
        );
        expect(
            scopeRequiredReason(
                { scope: null, yes: true },
                { localInstall: false, globalInstall: true }
            )
        ).toMatch(/--yes needs --scope/);
        expect(
            scopeRequiredReason(
                { scope: null, yes: true },
                { localInstall: true }
            )
        ).toBeNull();
        expect(scopeRequiredReason({ scope: 'global', yes: true })).toBeNull();
        expect(scopeRequiredReason({ scope: null, yes: false })).toBeNull();
    });
});

describe('globalPrecedenceNote', () => {
    it('says which agents run the global skills over a local install', () => {
        const note = globalPrecedenceNote();
        expect(note).toMatch(/Claude Code and Cline/);
        expect(note).toMatch(/refuses to prepare those repositories/);
    });
});

describe('resolveScope', () => {
    it('uses --scope when it is given', async () => {
        const prompt = vi.fn();
        expect(await resolveScope({ scope: 'local', yes: true }, prompt)).toBe(
            'local'
        );
        expect(
            await resolveScope({ scope: 'global', yes: false }, prompt)
        ).toBe('global');
        expect(prompt).not.toHaveBeenCalled();
    });

    it('refuses --yes without --scope in a folder with no local install', async () => {
        const prompt = vi.fn();
        await expect(
            resolveScope({ scope: null, yes: true }, prompt)
        ).rejects.toThrow(/--yes needs --scope/);
        await expect(
            resolveScope({ scope: null, yes: true }, prompt, {
                localInstall: false,
                globalInstall: true,
            })
        ).rejects.toThrow(/--scope global.*--scope local/s);
        expect(prompt).not.toHaveBeenCalled();
    });

    it('updates the local install for --yes without --scope in a folder that has one', async () => {
        const prompt = vi.fn();
        expect(
            await resolveScope({ scope: null, yes: true }, prompt, {
                localInstall: true,
                globalInstall: true,
            })
        ).toBe('local');
        expect(
            await resolveScope({ scope: 'global', yes: true }, prompt, {
                localInstall: true,
            })
        ).toBe('global');
        expect(prompt).not.toHaveBeenCalled();
    });

    it('asks when neither flag decides', async () => {
        const prompt = vi.fn().mockResolvedValue('local');
        expect(await resolveScope({ scope: null, yes: false }, prompt)).toBe(
            'local'
        );
        expect(prompt).toHaveBeenCalledTimes(1);
    });
});

describe('promptForAgents', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('should return selected agents when user selects Kiro', async () => {
        inquirer.prompt.mockResolvedValueOnce({ agents: ['kiro'] });

        const result = await promptForAgents();

        expect(result).toEqual(['kiro']);
        expect(inquirer.prompt).toHaveBeenCalledTimes(1);
    });

    it('should return selected agents when user selects Claude Code', async () => {
        inquirer.prompt.mockResolvedValueOnce({ agents: ['claude'] });

        const result = await promptForAgents();

        expect(result).toEqual(['claude']);
        expect(inquirer.prompt).toHaveBeenCalledTimes(1);
    });

    it('should return both agents when user selects both', async () => {
        inquirer.prompt.mockResolvedValueOnce({ agents: ['kiro', 'claude'] });

        const result = await promptForAgents();

        expect(result).toEqual(['kiro', 'claude']);
        expect(inquirer.prompt).toHaveBeenCalledTimes(1);
    });

    it('should re-prompt until at least one agent is selected', async () => {
        inquirer.prompt
            .mockResolvedValueOnce({ agents: [] })
            .mockResolvedValueOnce({ agents: ['kiro'] });

        const result = await promptForAgents();

        expect(result).toEqual(['kiro']);
        expect(inquirer.prompt).toHaveBeenCalledTimes(2);
    });

    it('should use checkbox type for multi-select', async () => {
        inquirer.prompt.mockResolvedValueOnce({ agents: ['kiro'] });

        await promptForAgents();

        expect(inquirer.prompt).toHaveBeenCalledWith([
            expect.objectContaining({
                type: 'checkbox',
                name: 'agents',
                choices: expect.arrayContaining([
                    expect.objectContaining({ name: 'Kiro', value: 'kiro' }),
                    expect.objectContaining({
                        name: 'Claude Code',
                        value: 'claude',
                    }),
                ]),
            }),
        ]);
    });

    it('should pre-check agents from manifest when provided', async () => {
        inquirer.prompt.mockResolvedValueOnce({ agents: ['kiro'] });

        await promptForAgents(['kiro']);

        const promptConfig = inquirer.prompt.mock.calls[0][0][0];
        const kiroChoice = promptConfig.choices.find((c) => c.value === 'kiro');
        expect(kiroChoice.checked).toBe(true);
    });

    it('names the install the pre-checked agents come from', async () => {
        const log = vi.spyOn(console, 'log').mockImplementation(() => {});
        inquirer.prompt
            .mockResolvedValueOnce({ agents: ['kiro'] })
            .mockResolvedValueOnce({ agents: ['codex'] });

        await promptForAgents(['kiro', 'claude'], { from: 'local' });
        await promptForAgents(['codex'], { from: 'global' });

        const printed = log.mock.calls.flat().join('\n');
        expect(printed).toContain(
            "From this folder's local install: kiro, claude (pre-selected)"
        );
        expect(printed).toContain(
            'From the global install: codex (pre-selected)'
        );
    });
});

describe('promptForConfirmation', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.spyOn(console, 'log').mockImplementation(() => {});
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('should return true when user confirms', async () => {
        inquirer.prompt.mockResolvedValueOnce({ confirmed: true });

        const result = await promptForConfirmation('Test summary');

        expect(result).toBe(true);
        expect(inquirer.prompt).toHaveBeenCalledTimes(1);
    });

    it('should return false when user cancels', async () => {
        inquirer.prompt.mockResolvedValueOnce({ confirmed: false });

        const result = await promptForConfirmation('Test summary');

        expect(result).toBe(false);
        expect(inquirer.prompt).toHaveBeenCalledTimes(1);
    });

    it('should not print the summary (summary is printed by reporter before this is called)', async () => {
        inquirer.prompt.mockResolvedValueOnce({ confirmed: true });

        await promptForConfirmation('Test summary');

        expect(console.log).not.toHaveBeenCalled();
    });

    it('should use confirm type for yes/no prompt', async () => {
        inquirer.prompt.mockResolvedValueOnce({ confirmed: true });

        await promptForConfirmation('Test summary');

        expect(inquirer.prompt).toHaveBeenCalledWith([
            expect.objectContaining({
                type: 'confirm',
                name: 'confirmed',
            }),
        ]);
    });

    it('should default to true (yes) for convenience', async () => {
        inquirer.prompt.mockResolvedValueOnce({ confirmed: true });

        await promptForConfirmation('Test summary');

        expect(inquirer.prompt).toHaveBeenCalledWith([
            expect.objectContaining({
                default: true,
            }),
        ]);
    });

    it('should ask about proceeding with installation', async () => {
        inquirer.prompt.mockResolvedValueOnce({ confirmed: true });

        await promptForConfirmation('Test summary');

        const promptConfig = inquirer.prompt.mock.calls[0][0][0];
        expect(promptConfig.message).toContain('Proceed');
    });
});

describe('promptForConflictResolution', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.spyOn(console, 'log').mockImplementation(() => {});
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('should return overwrite when user selects overwrite', async () => {
        inquirer.prompt.mockResolvedValueOnce({ resolution: 'overwrite' });

        const result = await promptForConflictResolution('test-skill');

        expect(result).toBe('overwrite');
        expect(inquirer.prompt).toHaveBeenCalledTimes(1);
    });

    it('should return skip when user selects skip', async () => {
        inquirer.prompt.mockResolvedValueOnce({ resolution: 'skip' });

        const result = await promptForConflictResolution('test-skill');

        expect(result).toBe('skip');
        expect(inquirer.prompt).toHaveBeenCalledTimes(1);
    });

    it('should return cancel when user selects cancel', async () => {
        inquirer.prompt.mockResolvedValueOnce({ resolution: 'cancel' });

        const result = await promptForConflictResolution('test-skill');

        expect(result).toBe('cancel');
        expect(inquirer.prompt).toHaveBeenCalledTimes(1);
    });

    it('should return overwriteAll when user selects overwrite all', async () => {
        inquirer.prompt.mockResolvedValueOnce({ resolution: 'overwriteAll' });

        const result = await promptForConflictResolution('test-skill');

        expect(result).toBe('overwriteAll');
        expect(inquirer.prompt).toHaveBeenCalledTimes(1);
    });

    it('should display conflict message with skill name', async () => {
        inquirer.prompt.mockResolvedValueOnce({ resolution: 'skip' });

        await promptForConflictResolution('my-awesome-skill');

        expect(console.log).toHaveBeenCalledWith(
            expect.stringContaining('my-awesome-skill')
        );
    });

    it('names the existing folder, so a run for several agents says which one', async () => {
        inquirer.prompt.mockResolvedValueOnce({ resolution: 'skip' });

        await promptForConflictResolution(
            'lb-setup',
            '/home/me/.claude/skills/lb-setup'
        );

        expect(console.log).toHaveBeenCalledWith(
            expect.stringContaining(
                '"lb-setup" already exists at /home/me/.claude/skills/lb-setup.'
            )
        );
    });

    it('should use select type for single selection', async () => {
        inquirer.prompt.mockResolvedValueOnce({ resolution: 'overwrite' });

        await promptForConflictResolution('test-skill');

        expect(inquirer.prompt).toHaveBeenCalledWith([
            expect.objectContaining({
                type: 'select',
                name: 'resolution',
            }),
        ]);
    });

    it('should include skill name in the prompt message', async () => {
        inquirer.prompt.mockResolvedValueOnce({ resolution: 'skip' });

        await promptForConflictResolution('specific-skill');

        const promptConfig = inquirer.prompt.mock.calls[0][0][0];
        expect(promptConfig.message).toContain('specific-skill');
    });

    it('should offer overwrite, overwrite all, skip, and cancel options', async () => {
        inquirer.prompt.mockResolvedValueOnce({ resolution: 'overwrite' });

        await promptForConflictResolution('test-skill');

        const promptConfig = inquirer.prompt.mock.calls[0][0][0];
        const values = promptConfig.choices.map((c) => c.value);

        expect(values).toContain('overwrite');
        expect(values).toContain('overwriteAll');
        expect(values).toContain('skip');
        expect(values).toContain('cancel');
    });

    it('should have descriptive labels for each option', async () => {
        inquirer.prompt.mockResolvedValueOnce({ resolution: 'overwrite' });

        await promptForConflictResolution('test-skill');

        const promptConfig = inquirer.prompt.mock.calls[0][0][0];

        const overwriteChoice = promptConfig.choices.find(
            (c) => c.value === 'overwrite'
        );
        const overwriteAllChoice = promptConfig.choices.find(
            (c) => c.value === 'overwriteAll'
        );
        const skipChoice = promptConfig.choices.find((c) => c.value === 'skip');
        const cancelChoice = promptConfig.choices.find(
            (c) => c.value === 'cancel'
        );

        expect(overwriteChoice.name).toContain('Overwrite');
        expect(overwriteAllChoice.name).toContain('Overwrite all');
        expect(skipChoice.name).toContain('Skip');
        expect(cancelChoice.name).toContain('Cancel');
    });
});

describe('groupSkillCategories', () => {
    const categories = [
        { name: 'Setup', skills: ['lb-setup'], required: true },
        { name: 'AI SDD', skills: ['ai-create', 'ai-plan'], ai: true },
        { name: 'Evaluation', skills: ['evaluate-predictions'] },
        { name: 'AI ADR', skills: ['ai-adr'], ai: true, individual: true },
        { name: 'Q&A', skills: ['indexing-and-qa'], individual: true },
        { name: 'AI Docs', skills: ['ai-doc', 'ai-doc-site'], ai: true },
        { name: 'Workflow', skills: ['ai-workflow'], hidden: true },
    ];
    const names = (sections) =>
        sections.map((s) => [s.title, s.categories.map((c) => c.name)]);

    it('lists every AI category together, after the native ones', () => {
        expect(names(groupSkillCategories(categories))).toEqual([
            ['Grouped Skills', ['Evaluation']],
            ['Individual Skills', ['Q&A']],
            ['AI Skills (ai-skills library)', ['AI SDD', 'AI Docs', 'AI ADR']],
        ]);
    });

    it('leaves out empty sections', () => {
        const nativeOnly = categories.filter((c) => !c.ai);
        expect(names(groupSkillCategories(nativeOnly))).toEqual([
            ['Grouped Skills', ['Evaluation']],
            ['Individual Skills', ['Q&A']],
        ]);
    });
});
