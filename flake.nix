{
  description = "kororin-dice: dev shell";

  # Pinned to the nixpkgs revision this Mac's nix-darwin system uses, so nodejs_22 is already in
  # /nix/store and entering the shell downloads nothing. Not taken from nix, on purpose:
  # - Playwright's browsers (large): `npx playwright install chromium webkit` uses its own cache;
  # - ffmpeg: only needed to render sound again, any ffmpeg on PATH (or FFMPEG=...) will do.
  inputs.nixpkgs.url = "github:NixOS/nixpkgs/3d8f0f3f72a6cd4d93d0ad13203f2ea1cb7e1456";

  outputs = { self, nixpkgs }:
    let
      systems = [ "aarch64-darwin" "x86_64-darwin" "aarch64-linux" "x86_64-linux" ];
      forAll = f: nixpkgs.lib.genAttrs systems (system: f nixpkgs.legacyPackages.${system});
    in
    {
      devShells = forAll (pkgs: {
        default = pkgs.mkShellNoCC {
          packages = [ pkgs.nodejs_22 ];
          shellHook = ''
            echo "kororin-dice: node $(node --version). npm ci, then npm run dev | build | test | smoke"
          '';
        };
      });
    };
}
