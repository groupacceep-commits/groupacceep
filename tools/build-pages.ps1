# Génère solutions.html et contact.html à partir des modèles de tools/pages/
# en reprenant l'en-tête, le pied de page, le logo animé et le paysage de index.html.
# Usage : powershell -ExecutionPolicy Bypass -File tools\build-pages.ps1
$root = Split-Path -Parent $PSScriptRoot
$utf8 = New-Object Text.UTF8Encoding($false)
$index = [IO.File]::ReadAllText((Join-Path $root 'index.html'), [Text.Encoding]::UTF8)

function Get-Block([string]$pattern) {
  $m = [regex]::Match($index, $pattern, 'Singleline')
  if (-not $m.Success) { throw "Bloc introuvable : $pattern" }
  if ($m.Groups.Count -gt 1 -and $m.Groups[1].Success) { return $m.Groups[1].Value }
  return $m.Value
}
# Les ancres de la page d'accueil deviennent index.html#...
function Convert-Links([string]$html) {
  $html = $html.Replace('href="#accueil"', 'href="index.html"')
  return [regex]::Replace($html, 'href="#([\w-]+)"', 'href="index.html#$1"')
}

$blocks = @{
  '<!--@HEAD-->'    = Get-Block '(  <link rel="icon".*?energy\.css">)'
  '<!--@HEADER-->'  = Convert-Links (Get-Block '<!-- ============ EN-TÊTE ============ -->.*?</header>')
  '<!--@FOOTER-->'  = Convert-Links (Get-Block '<!-- ============ PIED DE PAGE ============ -->.*?<button class="to-top".*?</button>')
  '<!--@SUNLOGO-->' = Get-Block '<!-- Logo ensoleillé animé -->\s*(<div class="sunlogo".*?<div class="sunlogo__disc">.*?</div>\s*</div>)'
  '<!--@SCENE-->'   = Get-Block '<!-- Paysage énergétique animé -->\s*(<svg class="hero3__scene".*?</svg>)'
}

Get-ChildItem (Join-Path $PSScriptRoot 'pages\*.html') | ForEach-Object {
  $page = [IO.File]::ReadAllText($_.FullName, [Text.Encoding]::UTF8)
  foreach ($k in $blocks.Keys) { $page = $page.Replace($k, $blocks[$k]) }
  # Lien actif : la page courante plutôt que l'accueil
  $page = $page.Replace('class="nav__link active"', 'class="nav__link"').Replace('<a href="' + $_.Name + '" class="nav__link">', '<a href="' + $_.Name + '" class="nav__link active">')
  [IO.File]::WriteAllText((Join-Path $root $_.Name), $page, $utf8)
  "Généré : $($_.Name)"
}
