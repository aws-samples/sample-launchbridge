// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: MIT-0
/**
 * UI Utilities
 *
 * Shared terminal formatting helpers. Uses chalk (already a dependency)
 * and ANSI escape codes — no additional dependencies required.
 */

import chalk from 'chalk';

// ─── Primitives ──────────────────────────────────────────────────────────────

export const dim = (s) => chalk.dim(s);

// ─── Status lines ─────────────────────────────────────────────────────────────

export const success = (msg) => console.log(chalk.green(`  ✓ ${msg}`));
export const warn = (msg) => console.log(chalk.yellow(`  ⚠ ${msg}`));
export const error = (msg) => console.log(chalk.red(`  ✗ ${msg}`));
export const info = (msg) => console.log(chalk.cyan(`  ℹ ${msg}`));
export const muted = (msg) => console.log(chalk.dim(`    ${msg}`));

// ─── Section / step headers ───────────────────────────────────────────────────

/**
 * Prints a numbered step header, e.g.
 *   ┌─ Step 1 ─ AWS Credentials ──────────────────────────────────────────────
 */
export function step(n, title) {
    const label = chalk.bold.white(` Step ${n} `);
    const titlePart = chalk.bold.cyan(` ${title} `);
    const line = '─'.repeat(Math.max(0, 72 - ` Step ${n}  ${title} `.length));
    console.log(
        '\n' +
            chalk.dim('┌─') +
            chalk.dim('─') +
            titlePart +
            chalk.dim('─' + line)
    );
    console.log('');
}

/**
 * Prints a plain section divider with a label.
 */
export function section(title) {
    const line = '─'.repeat(Math.max(0, 74 - title.length));
    console.log('\n' + chalk.bold.white(title) + ' ' + chalk.dim(line));
}

// ─── Dividers ─────────────────────────────────────────────────────────────────

export const divider = () => console.log(chalk.dim('─'.repeat(76)));
export const spacer = () => console.log('');

// ─── Key/value pairs (used in summary) ───────────────────────────────────────

export function kv(key, value) {
    const paddedKey = chalk.dim(key.padEnd(14));
    console.log(`  ${paddedKey} ${chalk.white(value)}`);
}

// ─── Next-step panel ──────────────────────────────────────────────────────────

/**
 * Splits plain `text` into lines of at most `width` characters at spaces. A
 * numbered line ("2. Run …") continues under its text, not under the number.
 * A word longer than `width` gets a line of its own.
 */
export function wrapText(text, width) {
    const indent = ' '.repeat((text.match(/^\d+\. /) || [''])[0].length);
    const lines = [];
    let line = '';
    for (const word of text.split(' ')) {
        const candidate = line ? `${line} ${word}` : word;
        if (line && candidate.length > width) {
            lines.push(line);
            line = indent + word;
        } else {
            line = candidate;
        }
    }
    lines.push(line);
    return lines;
}

const BADGE = ' NEXT STEP ';

/**
 * Prints the step the user has to take next in a box, so it stands out from
 * the report above it:
 *
 *   ╔══════════════════════════════════════════════════════════╗
 *   ║                                                          ║
 *   ║   NEXT STEP   Run lb-setup in this project               ║
 *   ║                                                          ║
 *   ║  1. Open your agent in this project.                     ║
 *   ╚══════════════════════════════════════════════════════════╝
 *
 * `lines` are plain text, wrapped to the box (an empty string is a blank
 * line). Every occurrence of `highlight` is shown in bold yellow.
 */
export function nextStepPanel(title, lines, { highlight } = {}) {
    const width = Math.max(40, Math.min(76, process.stdout.columns || 76));
    const textWidth = width - 5; // two borders, two spaces before, one after
    const emphasise = (s) =>
        highlight ? s.split(highlight).join(chalk.bold.yellow(highlight)) : s;
    const row = (styled, length) =>
        console.log(
            chalk.cyan('║') +
                '  ' +
                styled +
                ' '.repeat(Math.max(0, textWidth - length)) +
                ' ' +
                chalk.cyan('║')
        );

    spacer();
    console.log(chalk.cyan(`╔${'═'.repeat(width - 2)}╗`));
    row('', 0);
    wrapText(title, textWidth - BADGE.length - 2).forEach((part, i) => {
        const lead =
            i === 0 ? chalk.bold.black.bgCyan(BADGE) : ' '.repeat(BADGE.length);
        row(
            `${lead}  ${chalk.bold(emphasise(part))}`,
            BADGE.length + 2 + part.length
        );
    });
    row('', 0);
    for (const line of lines) {
        for (const part of wrapText(line, textWidth)) {
            row(emphasise(part), part.length);
        }
    }
    row('', 0);
    console.log(chalk.cyan(`╚${'═'.repeat(width - 2)}╝`));
    spacer();
}

// ─── Spinner ──────────────────────────────────────────────────────────────────

const SPINNER_FRAMES = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];

/**
 * Starts a spinner with a label. Returns a stop function that clears the line
 * and prints a final status line.
 *
 * @param {string} label
 * @returns {{ stop: (finalMsg?: string, failed?: boolean) => void }}
 */
export function spinner(label) {
    // Don't spin in non-TTY environments (CI logs, pipes)
    if (!process.stdout.isTTY) {
        process.stdout.write(`  ${label}...\n`);
        return {
            stop: (finalMsg) => {
                if (finalMsg) process.stdout.write(`  ${finalMsg}\n`);
            },
        };
    }

    let i = 0;
    const interval = setInterval(() => {
        process.stdout.write(
            `\r  ${chalk.cyan(SPINNER_FRAMES[i % SPINNER_FRAMES.length])} ${chalk.dim(label)}`
        );
        i++;
    }, 80);

    return {
        stop: (finalMsg, failed = false) => {
            clearInterval(interval);
            process.stdout.write('\r\x1b[K'); // clear the spinner line
            if (finalMsg) {
                const icon = failed ? chalk.red('✗') : chalk.green('✓');
                console.log(`  ${icon} ${finalMsg}`);
            }
        },
    };
}
