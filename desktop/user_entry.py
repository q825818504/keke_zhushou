"""Public client: only a read-only asset server and desktop window."""
import time

_entered = time.time() * 1000

import argparse
import json
import sys
from pathlib import Path
from runtime import APP_DATA, UPDATE_DATA, BUNDLE, guarded, launch_window, public_server, single_instance, local_workspace

SMOKE = """(() => {
 const checks = {};
 checks.noAdmin = !document.querySelector('#userAdminButton, #roleManagementView, #repoSyncButton');
 checks.defaultTeam = userActiveRoute === 'team' && !!document.querySelector('#userTeamRoute').textContent.trim();
 checks.characters = Object.keys(characterData).length >= 25;
 const savedOwned = userTeamOwnedNames;
 userTeamOwnedNames = new Set(Object.keys(characterData));
 const first = userTeamRecommendPlans()[0];
 const second = first && userTeamRecommendPlans("", new Set(first.memberNames))[0];
 checks.pairing = !!first && first.sourceRecord && first.memberNames.length === 4 &&
   (!second || (second.sourceRecord && second.memberNames.length === 4 && !first.memberNames.some(name => second.memberNames.includes(name))));
 checks.templates = teamTemplateKnowledge.teams.length >= 27;
 userTeamOwnedNames = savedOwned;
 for (const route of ['characters','arc-drives','cassettes','drive-blocks','role-build','role-build-plus','role-build-ultra','inventory','vision']) {
   showUserRoute(route);
   const panel = document.querySelector('[data-user-route-panel="' + route + '"]');
   checks[route] = !!panel && !panel.hidden && panel.textContent.trim().length > 20;
 }
 showUserRoute('characters');
 for (const name of Object.keys(characterData).slice(0,3)) applyCharacter(name);
 checks.selection = activeKnowledge.name === selectedCharacter;
 for (const tab of ['skills','build','cultivation']) {
   userActiveTab = tab; renderUserTabPanel(activeKnowledge);
   checks[tab] = document.querySelector('#userTabPanel').textContent.trim().length > 20;
 }
 showUserRoute('inventory');
 checks.visionModule = typeof window.KekeVision?.render === 'function';
 checks.inventoryModule = typeof window.KekeInventory?.render === 'function';
 checks.roleBuildModule = typeof window.KekeRoleBuild?.render === 'function';
 checks.ultraPriorities = !!document.querySelector('#userRoleBuildUltraRoute [data-role-build-tab="priorities"]');
 checks.standardRoleBuildModule = typeof window.KekeRoleBuildStandard?.render === 'function';
 return { origin:performance.timeOrigin, navigation:performance.getEntriesByType("navigation")[0].loadEventEnd, checks, errors: window.__desktopErrors, title: document.title,
   characterCount: Object.keys(characterData).length, viewport: [innerWidth,innerHeight] };
})()"""


def main():
    root = BUNDLE / 'public' if (BUNDLE/'public').exists() else Path(__file__).resolve().parents[1]/'build/desktop/public'
    configuration=None; startup_warning=None
    guide_required = False
    if '--startup-check' in sys.argv:
        from update_client import check_window, startup_check
        from update_protocol import atomic_json
        info=json.loads((BUNDLE/'release-info.json').read_text(encoding='utf-8'))
        report=Path(sys.argv[sys.argv.index('--startup-check')+1]).resolve()
        if report.parent!=UPDATE_DATA.resolve() or not report.name.startswith('startup-'):
            raise ValueError('启动检查返回路径无效')
        result=check_window(lambda progress: startup_check(info['version'],UPDATE_DATA,info['public_key'],root,progress,current_revision=info.get('revision',0)))
        if result is not None:
            if 'config' in result: result['config']=str(result['config'])
            atomic_json(report,result)
        return
    if (BUNDLE/'release-info.json').is_file():
        import diagnostics
        diagnostics.event('正式程序版本',version=json.loads((BUNDLE/'release-info.json').read_text(encoding='utf-8'))['version'])
        if not single_instance('可可助手','user'): return
        diagnostics.begin_session()
        from update_client import gate
        from release_lifecycle import needs_user_guide
        UPDATE_DATA.mkdir(parents=True, exist_ok=True)
        guide_required = needs_user_guide(sys.executable, APP_DATA, UPDATE_DATA)
        result=gate(json.loads((BUNDLE/'release-info.json').read_text(encoding='utf-8')),root,UPDATE_DATA)
        if result is None: return
        configuration=result['config']; startup_warning=result['warning']
    parser = argparse.ArgumentParser()
    parser.add_argument("--smoke-report")
    parser.add_argument("--screenshot")
    parser.add_argument('--vision-self-test')
    parser.add_argument('--native-self-test')
    args = parser.parse_args()
    from native.components import ComponentManager
    if args.native_self_test:
        import subprocess, tempfile, traceback
        from inventory.adapters.nte import NteAdapter
        manager=ComponentManager(APP_DATA / 'native-components')
        try:
            adapter=NteAdapter()
            adapter.prepare(manager.component_root())
            with tempfile.TemporaryDirectory(prefix='keke-core-check-') as directory:
                process=subprocess.run([str(adapter.executable),'version','--json'],cwd=directory,capture_output=True,text=True,encoding='utf-8',timeout=10,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
            if process.returncode:raise RuntimeError(process.stderr or 'Core startup failed')
            version=json.loads(process.stdout)
            matched=version.get('core_version')==adapter.expected_core_version==manager.identity['core_version']
            result={'ok':matched and version.get('protocol_version')==1,'version':version,'verified_files':len(manager.identity['files']),
                    'bundled_core':str(adapter.executable),'external_calculator_required':False,'empty_working_directory':True}
        except Exception:result={'ok':False,'error':traceback.format_exc()}
        Path(args.native_self_test).write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8')
        return
    if args.vision_self_test:
        import traceback
        from vision.smoke import check_bundle
        try:result=check_bundle()
        except Exception:result={'ok':False,'error':traceback.format_exc()}
        Path(args.vision_self_test).write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8')
        return
    if not (BUNDLE/'release-info.json').is_file() and not args.smoke_report and not single_instance("可可助手", "user"):
        return
    from inventory.service import InventoryService
    from inventory.ultra_priorities import software_root
    from vision.service import VisionService
    vision = VisionService(APP_DATA / "vision-scans")
    components = ComponentManager(APP_DATA / "native-components")
    # Native reads auto-detect the logged-in game UID from the 1.6 host record
    # beside HTGame.exe and bind the matching local account profile.
    def read_game_uid(pid):
        from inventory.account_uid_reader import read_uid
        return read_uid(pid, directory=components.config.get('game_directory'))

    inventory = InventoryService(APP_DATA / "player-inventory", components=components, vision=vision,
                                uid_reader=read_game_uid, software_root=software_root(sys.executable, getattr(sys, 'frozen', False)))
    server = public_server(root, 0 if args.smoke_report else 8767, workspace=local_workspace if configuration is None else None,
                           inventory=inventory, vision=vision,configuration=configuration,startup_warning=startup_warning,
                           guide_required=guide_required)
    smoke = SMOKE.replace("return { origin:", f"return {{ entered:{_entered}, shell:{time.time()*1000}, origin:") if args.smoke_report else SMOKE
    launch_window("可可助手", "user", server, report=args.smoke_report, screenshot=args.screenshot, smoke_js=smoke)


if __name__ == "__main__":
    guarded(main)
