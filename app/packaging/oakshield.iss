; The OAK Shield installer for Windows (Inno Setup 6), adapted from OAK box's. It installs the portable bundle
; (packaging/build_bundle.sh windows, unpacked to app\dist\oakshield-win64) for this user only: no admin rights,
; into %LOCALAPPDATA%\Programs\OAK Shield, with a Start menu entry and an uninstaller. Projects
; (Documents\OAK Shield) are the user's, never touched by it.
;
;   iscc /DAppVersion=0.1.0 app\packaging\oakshield.iss      ->  app\dist\OAKShield-0.1.0-setup.exe
;
; Unsigned for now: Windows SmartScreen asks "Run anyway" the first time.

#ifndef AppVersion
  #define AppVersion "0.0.0-dev"
#endif
#define Bundle "..\dist\oakshield-win64"

[Setup]
; Never change AppId: it's how a new version finds the old one to replace.
AppId={{B69A2F3D-6EB1-40E9-8FC9-4268A5C55554}
AppName=OAK Shield
AppVersion={#AppVersion}
AppVerName=OAK Shield {#AppVersion}
AppPublisher=OAK Shield contributors
AppPublisherURL=https://github.com/larsiusprime/opengrids_engine
AppSupportURL=https://github.com/larsiusprime/opengrids_engine/issues
; Per user, no admin: {autopf} is %LOCALAPPDATA%\Programs when not elevated.
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
DefaultDirName={autopf}\OAK Shield
DefaultGroupName=OAK Shield
DisableProgramGroupPage=yes
UninstallDisplayName=OAK Shield
UninstallDisplayIcon={app}\oakshield.ico
SetupIconFile=oakshield.ico
OutputDir=..\dist
OutputBaseFilename=OAKShield-{#AppVersion}-setup
Compression=lzma2/max
SolidCompression=yes
LZMANumBlockThreads=4
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
WizardStyle=modern
; Windows asks to close a running OAK Shield before replacing its files.
CloseApplications=yes

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: unchecked

[InstallDelete]
; An update replaces the whole runtime, so a library dropped from a newer version doesn't linger.
Type: filesandordirs; Name: "{app}\python"

[Files]
Source: "{#Bundle}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "oakshield.ico"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
; OAK Shield.exe (packaging/launcher): runs python\pythonw.exe -X utf8 -m oakshield beside it, with no console window.
; The app's own ID, which its window takes too (__main__.py), so the taskbar shows its icon, and a pinned one is OAK Shield.
Name: "{group}\OAK Shield"; Filename: "{app}\OAK Shield.exe"; WorkingDir: "{app}"; AppUserModelID: "OAKShield.OAKShield"
Name: "{autodesktop}\OAK Shield"; Filename: "{app}\OAK Shield.exe"; WorkingDir: "{app}"; AppUserModelID: "OAKShield.OAKShield"; Tasks: desktopicon

[Run]
Filename: "{app}\OAK Shield.exe"; WorkingDir: "{app}"; Description: "{cm:LaunchProgram,OAK Shield}"; Flags: nowait postinstall skipifsilent

[UninstallDelete]
; What Python wrote beside the code (compiled caches), so the folder goes entirely.
Type: filesandordirs; Name: "{app}\python"
