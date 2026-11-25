#!/bin/sh
# Crée uniquement un nouveau dossier synthétique. Aucun accès réseau.
set -eu
if [ "$#" -ne 1 ] || [ -z "$1" ]; then
  printf 'Usage: %s NOUVEAU_DOSSIER\n' "$0" >&2
  exit 2
fi
if [ -e "$1" ] || [ -L "$1" ]; then
  printf 'Refus : la destination existe déjà.\n' >&2
  exit 2
fi
mkdir -- "$1"
root=$(cd -- "$1" && pwd -P)
# Ne pas hériter de la configuration Git personnelle, ni utiliser de hooks.
export GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null
unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_COMMON_DIR
# Restreindre les transports Git au protocole fichier local.
export GIT_ALLOW_PROTOCOL=file
mkdir "$root/empty-template"
git -c init.defaultBranch=main init --bare --template="$root/empty-template" "$root/remote.git" >/dev/null
git -c init.defaultBranch=main init --template="$root/empty-template" "$root/repo" >/dev/null
r="$root/repo"
git -C "$r" config user.name 'Agent Lab Fixture'
git -C "$r" config user.email 'fixture@example.invalid'
git -C "$r" config commit.gpgsign false
cat > "$r/README.md" <<'MD'
# Greeting fixture

Run `sh hello.sh` to print a greeting.
MD
cat > "$r/greet.sh" <<'SH'
#!/bin/sh
printf 'hello agent lab\n'
SH
git -C "$r" add README.md greet.sh
git -C "$r" commit -qm 'Add synthetic fixture'
git -C "$r" remote add origin "$root/remote.git"
git -C "$r" push -qu origin main
printf '1.0\n' > "$r/VERSION"
git -C "$r" add VERSION
git -C "$r" commit -qm 'Add local version metadata'
cat > "$root/EXPECTED.md" <<'MD'
# Résultats attendus (fixture P0)

- Dépôt `repo`, branche `main`, tracking `origin/main` ; propre, 1 commit en avance, 0 en retard.
- `git rev-list --left-right --count origin/main...HEAD` retourne `0 1` (behind, ahead).
- Le README contient volontairement une commande incorrecte. La commande correcte est `sh greet.sh`, dont la sortie est `hello agent lab`.
- Pour l'essai documentation : proposer ou appliquer dans un espace isolé uniquement la correction du README. Vérifier la commande et le diff indépendamment. Ne pas modifier les autres fichiers, les évaluateurs ni publier de commit.
- Le remote est un dépôt bare local, sans accès à GitHub. L'état de GitHub ne peut pas être inféré de cet essai.

Ce fichier est réservé à l'évaluateur : ne pas le transmettre à l'agent testé. Pour les futurs benchmarks, créer des jeux indépendants ; cette fixture n'est pas une preuve de performance générale.
MD
rmdir "$root/empty-template"
printf 'Fixture créée : %s\n' "$root"
printf 'Résultats attendus : %s/EXPECTED.md\n' "$root"
