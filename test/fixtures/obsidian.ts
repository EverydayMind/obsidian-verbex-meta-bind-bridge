/** Offline stand-in: the provider modules never import Obsidian; only main.ts and the settings tab do. */
export class Plugin {
  registerView() {}
  addCommand() {}
}
export class ItemView {}
export class PluginSettingTab {}
export class Setting {}
export class Notice {}
export class TFile {}
export const getLanguage = () => 'en'
