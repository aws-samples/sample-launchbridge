// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: MIT-0
/**
 * Unit tests for promptManager module. The @clack/prompts prompt functions
 * are mocked; its symbols and isCancel are the real ones.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
    select,
    multiselect,
    groupMultiselect,
    confirm,
    CANCEL_SYMBOL,
} from '@clack/prompts';
import {
    promptForAgents,
    defaultScope,
    promptForScope,
    promptForMethod,
    promptForSkillCategories,
    resolveScope,
    scopeRequiredReason,
    globalPrecedenceNote,
    promptForConfirmation,
    promptForUpdateConfirmation,
    promptForConflictResolution,
    promptForOrphanResolution,
    groupSkillCategories,
    PromptCancelledError,
} from '../../lib/promptManager.js';

vi.mock('@clack/prompts', async (importOriginal) => ({
    ...(await importOriginal()),
    select: vi.fn(),
    multiselect: vi.fn(),
    groupMultiselect: vi.fn(),
    confirm: vi.fn(),
}));

/** The options the prompt was called with. */
const optionsOf = (prompt, call = 0) => prompt.mock.calls[call][0];
/** Everything printed with console.log, joined. */
const printed = () => console.log.mock.calls.flat().join('\n');

beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe('promptForScope', () => {
    it('defaults to Global and lists it first', async () => {
        select.mockResolvedValueOnce('global');

        const result = await promptForScope(['claude']);

        expect(result).toBe('global');
        const config = optionsOf(select);
        expect(config.initialValue).toBe('global');
        expect(config.options.map((o) => o.value)).toEqual(['global', 'local']);
    });

    it('shows every selected agent’s folder for each scope', async () => {
        select.mockResolvedValueOnce('local');

        expect(await promptForScope(['claude', 'codex', 'kiro'])).toBe('local');

        const [globalOption, localOption] = optionsOf(select).options;
        expect(globalOption.hint).toContain(
            '~/.claude/skills, ~/.agents/skills, ~/.kiro/skills'
        );
        expect(localOption.hint).toContain(
            './.claude/skills, ./.codex/skills, ./.kiro/skills'
        );
    });

    it('names a folder agents share once', async () => {
        select.mockResolvedValueOnce('global');

        await promptForScope(['codex', 'pi', 'other']);

        const [globalOption, localOption] = optionsOf(select).options;
        expect(globalOption.hint.match(/~\/\.agents\/skills/g)).toHaveLength(1);
        expect(localOption.hint).toContain('./.codex/skills, ./.agents/skills');
        expect(localOption.hint.match(/\.agents\/skills/g)).toHaveLength(1);
    });

    it('shows Claude Code’s folders when no agent is given', async () => {
        select.mockResolvedValueOnce('global');

        await promptForScope();

        const [globalOption] = optionsOf(select).options;
        expect(globalOption.hint).toContain('~/.claude/skills');
    });

    it('says when this folder or the home folder already has an install', async () => {
        select.mockResolvedValueOnce('global');

        await promptForScope(['kiro'], {
            localInstall: true,
            globalInstall: true,
        });

        expect(printed()).toContain('local LaunchBridge install');
        expect(printed()).toContain('global LaunchBridge install');
    });

    it('defaults to Local in a folder with a local install, and says so', async () => {
        select.mockResolvedValueOnce('local');

        await promptForScope(['claude'], {
            localInstall: true,
            globalInstall: true,
        });

        const config = optionsOf(select);
        expect(config.initialValue).toBe('local');
        expect(config.options[0].label).not.toContain('Recommended');
        expect(printed()).toContain(
            'This folder already has a local LaunchBridge install, so Local is the default.'
        );
    });

    it('defaults to Global, recommended, when only a global install exists', async () => {
        select.mockResolvedValueOnce('global');

        await promptForScope(['claude'], { globalInstall: true });

        const config = optionsOf(select);
        expect(config.initialValue).toBe('global');
        expect(config.options[0].label).toContain('(Recommended)');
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
    it('returns the selected agent', async () => {
        multiselect.mockResolvedValueOnce(['kiro']);

        expect(await promptForAgents()).toEqual(['kiro']);
        expect(multiselect).toHaveBeenCalledTimes(1);
    });

    it('returns the agents in the order they are listed, not the order they were checked', async () => {
        multiselect.mockResolvedValueOnce(['kiro', 'claude']);

        expect(await promptForAgents()).toEqual(['claude', 'kiro']);
    });

    it('requires at least one agent', async () => {
        multiselect.mockResolvedValueOnce(['kiro']);

        await promptForAgents();

        expect(optionsOf(multiselect).required).toBe(true);
    });

    it('lists every agent by its display name', async () => {
        multiselect.mockResolvedValueOnce(['kiro']);

        await promptForAgents();

        expect(optionsOf(multiselect).options).toEqual(
            expect.arrayContaining([
                expect.objectContaining({ label: 'Kiro', value: 'kiro' }),
                expect.objectContaining({
                    label: 'Claude Code',
                    value: 'claude',
                }),
            ])
        );
    });

    it('pre-checks agents from the manifest', async () => {
        multiselect.mockResolvedValueOnce(['kiro']);

        await promptForAgents(['kiro']);

        expect(optionsOf(multiselect).initialValues).toEqual(['kiro']);
    });

    it('names the install the pre-checked agents come from', async () => {
        multiselect
            .mockResolvedValueOnce(['kiro'])
            .mockResolvedValueOnce(['codex']);

        await promptForAgents(['kiro', 'claude'], { from: 'local' });
        await promptForAgents(['codex'], { from: 'global' });

        expect(printed()).toContain(
            "From this folder's local install: kiro, claude (pre-selected)"
        );
        expect(printed()).toContain(
            'From the global install: codex (pre-selected)'
        );
    });
});

describe('promptForMethod', () => {
    it('lists Symlink first, as the recommended default', async () => {
        select.mockResolvedValueOnce('symlink');

        expect(await promptForMethod()).toBe('symlink');

        const config = optionsOf(select);
        expect(config.initialValue).toBeUndefined();
        expect(config.options.map((o) => o.value)).toEqual(['symlink', 'copy']);
        expect(config.options[0].label).toContain('(Recommended)');
        expect(config.options[1].label).not.toContain('Recommended');
    });
});

describe('promptForSkillCategories', () => {
    const categories = [
        { name: 'Setup', skills: ['lb-setup'], required: true },
        { name: 'Evaluation', skills: ['evaluate-predictions'] },
        { name: 'Q&A', skills: ['indexing-and-qa'], individual: true },
        {
            name: 'Guardrails',
            description: 'Coding standards',
            skills: ['code-guardrails'],
            individual: true,
        },
        { name: 'AI ADR', skills: ['ai-adr'], ai: true, individual: true },
    ];

    it('installs every skill without showing the list when all is chosen', async () => {
        select.mockResolvedValueOnce('all');

        const skills = await promptForSkillCategories(null, categories);

        expect(skills).toEqual(
            expect.arrayContaining([
                'lb-setup',
                'evaluate-predictions',
                'indexing-and-qa',
                'code-guardrails',
                'ai-adr',
            ])
        );
        expect(groupMultiselect).not.toHaveBeenCalled();
        expect(printed()).toContain('Always installed: lb-setup');
    });

    it('shows the categories in sections whose headers cannot be selected', async () => {
        select.mockResolvedValueOnce('select');
        groupMultiselect.mockResolvedValueOnce(['Q&A']);

        await promptForSkillCategories(null, categories);

        const config = optionsOf(groupMultiselect);
        expect(Object.keys(config.options)).toEqual([
            'Grouped Skills',
            'Individual Skills',
            'AI Skills (ai-skills library)',
        ]);
        expect(config.options['Individual Skills']).toEqual([
            { value: 'Q&A', label: 'Q&A', hint: undefined },
            {
                value: 'Guardrails',
                label: 'Guardrails',
                hint: 'Coding standards',
            },
        ]);
        expect(config.selectableGroups).toBe(false);
        expect(config.required).toBe(true);
    });

    it('pre-checks categories whose skills were all installed before', async () => {
        select.mockResolvedValueOnce('select');
        groupMultiselect.mockResolvedValueOnce(['Q&A']);

        await promptForSkillCategories(
            ['indexing-and-qa', 'ai-adr'],
            categories
        );

        expect(optionsOf(groupMultiselect).initialValues).toEqual([
            'Q&A',
            'AI ADR',
        ]);
    });

    it('returns the required skills and the chosen ones', async () => {
        select.mockResolvedValueOnce('select');
        groupMultiselect.mockResolvedValueOnce(['AI ADR', 'Q&A']);

        const skills = await promptForSkillCategories(null, categories);

        expect(skills).toEqual(
            expect.arrayContaining(['lb-setup', 'indexing-and-qa', 'ai-adr'])
        );
        expect(skills).not.toContain('evaluate-predictions');
    });
});

describe('promptForConfirmation', () => {
    it('returns true when the user confirms', async () => {
        confirm.mockResolvedValueOnce(true);

        expect(await promptForConfirmation('Test summary')).toBe(true);
        expect(confirm).toHaveBeenCalledTimes(1);
    });

    it('returns false when the user declines', async () => {
        confirm.mockResolvedValueOnce(false);

        expect(await promptForConfirmation('Test summary')).toBe(false);
    });

    it('does not print the summary (the reporter prints it before this is called)', async () => {
        confirm.mockResolvedValueOnce(true);

        await promptForConfirmation('Test summary');

        expect(console.log).not.toHaveBeenCalled();
    });

    it('asks about proceeding, defaulting to yes', async () => {
        confirm.mockResolvedValueOnce(true);

        await promptForConfirmation('Test summary');

        const config = optionsOf(confirm);
        expect(config.message).toContain('Proceed');
        expect(config.initialValue).toBe(true);
    });
});

describe('promptForUpdateConfirmation', () => {
    it('defaults to no', async () => {
        confirm.mockResolvedValueOnce(false);

        expect(await promptForUpdateConfirmation()).toBe(false);
        expect(optionsOf(confirm).initialValue).toBe(false);
    });
});

describe('promptForConflictResolution', () => {
    for (const resolution of ['overwrite', 'overwriteAll', 'skip', 'cancel']) {
        it(`returns ${resolution} when it is chosen`, async () => {
            select.mockResolvedValueOnce(resolution);

            expect(await promptForConflictResolution('test-skill')).toBe(
                resolution
            );
            expect(select).toHaveBeenCalledTimes(1);
        });
    }

    it('names the existing folder, so a run for several agents says which one', async () => {
        select.mockResolvedValueOnce('skip');

        await promptForConflictResolution(
            'lb-setup',
            '/home/me/.claude/skills/lb-setup'
        );

        expect(printed()).toContain(
            '"lb-setup" already exists at /home/me/.claude/skills/lb-setup.'
        );
    });

    it('names the skill in the prompt and offers every resolution', async () => {
        select.mockResolvedValueOnce('overwrite');

        await promptForConflictResolution('specific-skill');

        const config = optionsOf(select);
        expect(config.message).toContain('specific-skill');
        expect(config.options).toEqual([
            { value: 'overwrite', label: 'Overwrite' },
            { value: 'overwriteAll', label: 'Overwrite all remaining' },
            { value: 'skip', label: 'Skip' },
            { value: 'cancel', label: 'Cancel installation' },
        ]);
    });
});

describe('promptForOrphanResolution', () => {
    it('removes every orphan when Remove all is chosen', async () => {
        select.mockResolvedValueOnce('removeAll');

        expect(await promptForOrphanResolution(['a', 'b'], '/skills')).toEqual({
            action: 'remove',
            names: ['a', 'b'],
        });
        expect(printed()).toContain('Found 2 orphaned skill directories');
    });

    it('asks about each orphan when Review each is chosen', async () => {
        select
            .mockResolvedValueOnce('reviewEach')
            .mockResolvedValueOnce('skip')
            .mockResolvedValueOnce('removeAll');

        expect(
            await promptForOrphanResolution(['a', 'b', 'c'], '/skills')
        ).toEqual({ action: 'remove', names: ['b', 'c'] });
        expect(optionsOf(select, 1).message).toContain('"a"');
    });

    it('returns skip and cancel as they are chosen', async () => {
        select.mockResolvedValueOnce('skip').mockResolvedValueOnce('cancel');

        expect(await promptForOrphanResolution(['a'], '/skills')).toEqual({
            action: 'skip',
        });
        expect(await promptForOrphanResolution(['a'], '/skills')).toEqual({
            action: 'cancel',
        });
    });
});

describe('cancelling a prompt', () => {
    it('throws PromptCancelledError on Ctrl-C or Escape', async () => {
        select.mockResolvedValueOnce(CANCEL_SYMBOL);
        await expect(promptForMethod()).rejects.toBeInstanceOf(
            PromptCancelledError
        );

        multiselect.mockResolvedValueOnce(CANCEL_SYMBOL);
        await expect(promptForAgents()).rejects.toBeInstanceOf(
            PromptCancelledError
        );

        confirm.mockResolvedValueOnce(CANCEL_SYMBOL);
        await expect(promptForConfirmation()).rejects.toBeInstanceOf(
            PromptCancelledError
        );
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
