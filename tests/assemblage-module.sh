set -eu
script=$(realpath ci/module.sh)
temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT
cd "$temp"
mkdir ci;cp "$script" ci/module.sh;script=ci/module.sh
mkdir -p .module/ci/module docs/images .module/docs/images web .module/web
touch .module/ci/module/fabriquer.sh
for f in README.md docs/images/accroche.jpg docs/images/epoques.jpg;do echo public >"$f";echo prive >".module/$f";done
touch .module/docs/images/exemple.jpg
echo public > web/test.js
echo prive > .module/web/test.js
if bash "$script" poser;then exit 1;fi
grep -qx public web/test.js
mv .module/web/test.js .module/web/autre.js
bash "$script" poser
for f in README.md docs/images/accroche.jpg docs/images/epoques.jpg;do grep -qx public "$f";done
test ! -f docs/images/exemple.jpg
grep -qx prive web/autre.js
echo OK
