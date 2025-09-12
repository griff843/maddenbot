const { SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, StringSelectMenuBuilder, ButtonBuilder, ButtonStyle, PermissionFlagsBits, ModalBuilder, TextInputBuilder, TextInputStyle } = require('discord.js');
const config = require('../config');
const rulesStore = require('../services/rules/store');
const rulesRender = require('../services/rules/render');
const rulesNormalizer = require('../services/rules/normalize');

const COMMISSIONER_ROLE_ID = process.env.COMMISSIONER_ROLE_ID;
const LG_RULES_CHANNEL_ID = process.env.LG_RULES_CHANNEL_ID;
const TEST_MODE = process.env.TEST_MODE === 'true';

if (!COMMISSIONER_ROLE_ID) {
    console.warn('WARNING: COMMISSIONER_ROLE_ID not set in environment');
}
if (!LG_RULES_CHANNEL_ID) {
    console.warn('WARNING: LG_RULES_CHANNEL_ID not set in environment');
}

module.exports = {
    data: new SlashCommandBuilder()
        .setName('rules')
        .setDescription('Manage and view league rules')
        .addSubcommand(subcommand =>
            subcommand
                .setName('post')
                .setDescription('Post rules to the designated channel (Commissioner only)')
                .addStringOption(option =>
                    option
                        .setName('section')
                        .setDescription('Specific section to post (optional - posts all if not specified)')
                        .setRequired(false)
                        .setAutocomplete(true)))
        .addSubcommand(subcommand =>
            subcommand
                .setName('view')
                .setDescription('View league rules')
                .addStringOption(option =>
                    option
                        .setName('section')
                        .setDescription('Specific section to view')
                        .setRequired(false)
                        .setAutocomplete(true)))
        .addSubcommand(subcommand =>
            subcommand
                .setName('search')
                .setDescription('Search rules for specific content')
                .addStringOption(option =>
                    option
                        .setName('query')
                        .setDescription('Search term or phrase')
                        .setRequired(true)))
        .addSubcommand(subcommand =>
            subcommand
                .setName('set')
                .setDescription('Set or update a rules section (Commissioner only)')
                .addStringOption(option =>
                    option
                        .setName('section')
                        .setDescription('Section name to update')
                        .setRequired(true)
                        .setAutocomplete(true)))
        .addSubcommand(subcommand =>
            subcommand
                .setName('changelog')
                .setDescription('View recent rules changes')
                .addIntegerOption(option =>
                    option
                        .setName('limit')
                        .setDescription('Number of changes to show (default: 10)')
                        .setRequired(false)
                        .setMinValue(1)
                        .setMaxValue(50)))
        .addSubcommand(subcommand =>
            subcommand
                .setName('export')
                .setDescription('Export rules in JSON or Markdown format (Commissioner only)')
                .addStringOption(option =>
                    option
                        .setName('format')
                        .setDescription('Export format')
                        .setRequired(true)
                        .addChoices(
                            { name: 'JSON', value: 'json' },
                            { name: 'Markdown', value: 'markdown' },
                            { name: 'Both', value: 'both' }
                        ))),

    async autocomplete(interaction) {
        const focusedOption = interaction.options.getFocused(true);
        
        if (focusedOption.name === 'section') {
            const sections = rulesStore.getAllSectionNames();
            const filtered = sections.filter(section =>
                section.toLowerCase().includes(focusedOption.value.toLowerCase())
            );
            
            await interaction.respond(
                filtered.slice(0, 25).map(section => ({
                    name: section,
                    value: section
                }))
            );
        }
    },

    async execute(interaction) {
        await interaction.deferReply({ flags: 64 }); // EPHEMERAL flag
        
        const subcommand = interaction.options.getSubcommand();

        try {
            switch (subcommand) {
                case 'post':
                    return await handlePost(interaction);
                case 'view':
                    return await handleView(interaction);
                case 'search':
                    return await handleSearch(interaction);
                case 'set':
                    return await handleSet(interaction);
                case 'export':
                    return await handleExport(interaction);
                case 'changelog':
                    return await handleChangelog(interaction);
                default:
                    return await interaction.editReply({
                        content: 'Unknown subcommand.',
                        flags: 64 // EPHEMERAL flag
                    });
            }
        } catch (error) {
            console.error('Rules command error:', error);
            return await interaction.editReply({
                content: 'An error occurred while processing the rules command.',
                flags: 64 // EPHEMERAL flag
            });
        }
    }
};

async function handlePost(interaction) {
    if (!hasCommissionerPermission(interaction)) {
        return await interaction.editReply({
            content: 'Only commissioners can post rules.',
            flags: 64 // EPHEMERAL flag
        });
    }

    if (!LG_RULES_CHANNEL_ID) {
        return await interaction.editReply({
            content: 'Rules channel not configured. Please set LG_RULES_CHANNEL_ID.',
            flags: 64 // EPHEMERAL flag
        });
    }

    const sectionName = interaction.options.getString('section');
    const channel = interaction.guild.channels.cache.get(LG_RULES_CHANNEL_ID);
    
    if (!channel) {
        return await interaction.editReply({
            content: 'Rules channel not found.',
            flags: 64 // EPHEMERAL flag
        });
    }

    try {
        if (sectionName) {
            // Post specific section
            const section = rulesStore.getSection(sectionName);
            if (!section) {
                return await interaction.editReply({
                    content: `Section "${sectionName}" not found.`,
                    flags: 64 // EPHEMERAL flag
                });
            }

            const { embeds, components } = await rulesRender.renderSection(section, sectionName, 0);
            const message = await channel.send({
                embeds,
                components
            });

            if (!TEST_MODE) {
                await message.pin();
            }

            return await interaction.editReply({
                content: `${TEST_MODE ? '(TEST) ' : ''}Posted section "${sectionName}" to rules channel.`,
                flags: 64 // EPHEMERAL flag
            });
        } else {
            // Post table of contents
            const { embed, components } = rulesRender.renderTableOfContents();
            const message = await channel.send({
                embeds: [embed],
                components
            });

            if (!TEST_MODE) {
                await message.pin();
            }

            return await interaction.editReply({
                content: `${TEST_MODE ? '(TEST) ' : ''}Posted rules table of contents to channel.`,
                flags: 64 // EPHEMERAL flag
            });
        }
    } catch (error) {
        console.error('Error posting rules:', error);
        return await interaction.editReply({
            content: 'Failed to post rules to channel.',
            flags: 64 // EPHEMERAL flag
        });
    }
}

async function handleView(interaction) {
    const sectionName = interaction.options.getString('section');

    if (sectionName) {
        const section = rulesStore.getSection(sectionName);
        if (!section) {
            return await interaction.editReply({
                content: `Section "${sectionName}" not found.`,
                flags: 64 // EPHEMERAL flag
            });
        }

        const { embeds, components } = await rulesRender.renderSection(section, sectionName, 0);
        return await interaction.editReply({
            embeds,
            components,
            flags: 64 // EPHEMERAL flag
        });
    } else {
        const { embed, components } = rulesRender.renderTableOfContents();
        return await interaction.editReply({
            embeds: [embed],
            components,
            flags: 64 // EPHEMERAL flag
        });
    }
}

async function handleSearch(interaction) {
    const query = interaction.options.getString('query');
    const results = rulesStore.searchRules(query);

    if (results.length === 0) {
        return await interaction.editReply({
            content: `No results found for "${query}".`,
            flags: 64 // EPHEMERAL flag
        });
    }

    const { embeds, components } = await rulesRender.renderSearchResults(results, query, 0);
    return await interaction.editReply({
        embeds,
        components,
        flags: 64 // EPHEMERAL flag
    });
}

async function handleSet(interaction) {
    if (!hasCommissionerPermission(interaction)) {
        return await interaction.editReply({
            content: 'Only commissioners can modify rules.',
            flags: 64 // EPHEMERAL flag
        });
    }

    const sectionName = interaction.options.getString('section');
    
    // Create modal for content input
    const modal = new ModalBuilder()
        .setCustomId(`rules_set_modal_${sectionName}`)
        .setTitle(`Update Rules: ${sectionName}`);

    const contentInput = new TextInputBuilder()
        .setCustomId('content')
        .setLabel('Rules Content')
        .setStyle(TextInputStyle.Paragraph)
        .setPlaceholder('Enter the new content for this rules section...')
        .setRequired(true)
        .setMaxLength(4000);

    const reasonInput = new TextInputBuilder()
        .setCustomId('reason')
        .setLabel('Reason for Change')
        .setStyle(TextInputStyle.Short)
        .setPlaceholder('Brief reason for this change (optional)')
        .setRequired(false)
        .setMaxLength(200);

    // Get current content if section exists to pre-fill
    const currentSection = rulesStore.getSection(sectionName);
    if (currentSection) {
        const truncatedContent = currentSection.content.length > 3500 
            ? currentSection.content.substring(0, 3500) + '...'
            : currentSection.content;
        contentInput.setValue(truncatedContent);
    }

    const firstActionRow = new ActionRowBuilder().addComponents(contentInput);
    const secondActionRow = new ActionRowBuilder().addComponents(reasonInput);
    
    modal.addComponents(firstActionRow, secondActionRow);

    return await interaction.showModal(modal);
}

async function handleExport(interaction) {
    if (!hasCommissionerPermission(interaction)) {
        return await interaction.editReply({
            content: 'Only commissioners can export rules.',
            flags: 64 // EPHEMERAL flag
        });
    }

    const format = interaction.options.getString('format');
    
    try {
        const timestamp = Date.now();
        const files = [];

        if (format === 'both') {
            // Export both formats
            const jsonExport = rulesStore.exportRules('json');
            const markdownExport = rulesStore.exportRules('markdown');

            files.push(
                {
                    attachment: Buffer.from(jsonExport, 'utf-8'),
                    name: `rules_export_${timestamp}.json`
                },
                {
                    attachment: Buffer.from(markdownExport, 'utf-8'),
                    name: `rules_export_${timestamp}.md`
                }
            );
        } else {
            // Export single format
            const exported = rulesStore.exportRules(format);
            const extension = format === 'json' ? 'json' : 'md';
            
            files.push({
                attachment: Buffer.from(exported, 'utf-8'),
                name: `rules_export_${timestamp}.${extension}`
            });
        }

        return await interaction.editReply({
            content: `Rules exported in ${format.toUpperCase()} format:`,
            files: files,
            flags: 64 // EPHEMERAL flag
        });
    } catch (error) {
        console.error('Error exporting rules:', error);
        return await interaction.editReply({
            content: 'Failed to export rules.',
            flags: 64 // EPHEMERAL flag
        });
    }
}

// Handler functions for component interactions
async function handleSectionSelect(interaction) {
    await interaction.deferUpdate();
    const sectionKey = interaction.values[0];
    const section = rulesStore.getSection(sectionKey);
    
    if (!section) {
        return await interaction.editReply({
            content: `Section "${sectionKey}" not found.`,
            flags: 64 // EPHEMERAL flag
        });
    }

    const { embeds, components } = rulesRender.renderSection(section, sectionKey, 0);
    return await interaction.editReply({
        embeds,
        components
    });
}

async function handleNavigation(interaction) {
    await interaction.deferUpdate();
    const customId = interaction.customId;
    const parts = customId.split('_');
    const sectionKey = parts[2];
    const page = parseInt(parts[3]);

    const section = rulesStore.getSection(sectionKey);
    if (!section) {
        return await interaction.editReply({
            content: 'Section not found.',
            flags: 64 // EPHEMERAL flag
        });
    }

    const { embeds, components } = rulesRender.renderSection(section, sectionKey, page);
    return await interaction.editReply({
        embeds,
        components
    });
}

async function handleBackToToc(interaction) {
    await interaction.deferUpdate();
    const { embed, components } = rulesRender.renderTableOfContents();
    return await interaction.editReply({
        embeds: [embed],
        components
    });
}

async function handleSearchNavigation(interaction) {
    await interaction.deferUpdate();
    const customId = interaction.customId;
    const parts = customId.split('_');
    const page = parseInt(parts[2]);
    const encodedQuery = parts[3];
    const query = Buffer.from(encodedQuery, 'base64').toString();

    const results = rulesStore.searchRules(query);
    const { embeds, components } = rulesRender.renderSearchResults(results, query, page);
    
    return await interaction.editReply({
        embeds,
        components
    });
}

async function handleSetModal(interaction) {
    await interaction.deferReply({ flags: 64 }); // EPHEMERAL flag
    
    if (!hasCommissionerPermission(interaction)) {
        return await interaction.editReply({
            content: 'Only commissioners can modify rules.',
            flags: 64 // EPHEMERAL flag
        });
    }

    const sectionName = interaction.customId.replace('rules_set_modal_', '');
    const content = interaction.fields.getTextInputValue('content');
    const reason = interaction.fields.getTextInputValue('reason') || 'No reason provided';

    try {
        const normalizedContent = rulesNormalizer.normalize(content);
        const success = await rulesStore.setSection(sectionName, normalizedContent, {
            user: interaction.user.tag,
            userId: interaction.user.id,
            reason: reason,
            timestamp: new Date().toISOString()
        });

        if (success) {
            return await interaction.editReply({
                content: `✅ Section "${sectionName}" has been updated successfully.`,
                flags: 64 // EPHEMERAL flag
            });
        } else {
            return await interaction.editReply({
                content: `❌ Failed to update section "${sectionName}".`,
                flags: 64 // EPHEMERAL flag
            });
        }
    } catch (error) {
        console.error('Error setting rules section:', error);
        return await interaction.editReply({
            content: 'An error occurred while updating the rules section.',
            flags: 64 // EPHEMERAL flag
        });
    }
}

async function handleChangelog(interaction) {
    const limit = interaction.options.getInteger('limit') || 10;
    
    try {
        const changelog = await rulesStore.loadChangelog();
        const { embeds, components } = rulesRender.renderChangelog(changelog, limit);
        
        return await interaction.editReply({
            embeds,
            components,
            flags: 64 // EPHEMERAL flag
        });
    } catch (error) {
        console.error('Error loading changelog:', error);
        return await interaction.editReply({
            content: 'Failed to load changelog.',
            flags: 64 // EPHEMERAL flag
        });
    }
}

function hasCommissionerPermission(interaction) {
    if (!COMMISSIONER_ROLE_ID) {
        console.warn('Commissioner role not configured, allowing admin users');
        return interaction.member.permissions.has(PermissionFlagsBits.Administrator);
    }
    
    return interaction.member.roles.cache.has(COMMISSIONER_ROLE_ID) || 
           interaction.member.permissions.has(PermissionFlagsBits.Administrator);
}

// Export the command module with interaction handlers
module.exports.handleButtonInteraction = async function(interaction) {
    try {
        const customId = interaction.customId;
        
        if (customId.startsWith('rules_nav_')) {
            await handleNavigation(interaction);
        } else if (customId === 'rules_back_to_toc') {
            await handleBackToToc(interaction);
        } else if (customId.startsWith('search_nav_')) {
            await handleSearchNavigation(interaction);
        } else {
            await interaction.reply({
                content: 'Unknown rules button interaction.',
                flags: 64 // EPHEMERAL flag
            });
        }
    } catch (error) {
        console.error('Error handling rules button interaction:', error);
        
        const errorMessage = {
            content: 'An error occurred while processing the rules interaction.',
            flags: 64 // EPHEMERAL flag
        };

        if (interaction.replied) {
            console.error('Cannot send error message - interaction already replied');
        } else if (interaction.deferred) {
            await interaction.editReply(errorMessage);
        } else {
            await interaction.reply(errorMessage);
        }
    }
};

module.exports.handleSelectMenuInteraction = async function(interaction) {
    try {
        const customId = interaction.customId;
        
        if (customId === 'rules_section_select') {
            await handleSectionSelect(interaction);
        } else {
            await interaction.reply({
                content: 'Unknown rules select menu interaction.',
                flags: 64 // EPHEMERAL flag
            });
        }
    } catch (error) {
        console.error('Error handling rules select menu interaction:', error);
        
        const errorMessage = {
            content: 'An error occurred while processing the rules selection.',
            flags: 64 // EPHEMERAL flag
        };

        if (interaction.replied) {
            console.error('Cannot send error message - interaction already replied');
        } else if (interaction.deferred) {
            await interaction.editReply(errorMessage);
        } else {
            await interaction.reply(errorMessage);
        }
    }
};

module.exports.handleModalSubmit = async function(interaction) {
    try {
        if (interaction.customId.startsWith('rules_set_modal_')) {
            await handleSetModal(interaction);
        } else {
            await interaction.reply({
                content: 'Unknown rules modal submission.',
                flags: 64 // EPHEMERAL flag
            });
        }
    } catch (error) {
        console.error('Error handling rules modal submission:', error);
        
        const errorMessage = {
            content: 'An error occurred while processing the rules modal.',
            flags: 64 // EPHEMERAL flag
        };

        if (interaction.replied) {
            console.error('Cannot send error message - interaction already replied');
        } else if (interaction.deferred) {
            await interaction.editReply(errorMessage);
        } else {
            await interaction.reply(errorMessage);
        }
    }
};