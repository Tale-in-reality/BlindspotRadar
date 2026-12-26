param([string]$File,[string]$Out)
$ErrorActionPreference='Stop'
$deck=$null
try{
 $app=New-Object -ComObject PowerPoint.Application
 $prior=$app.AutomationSecurity
 $app.AutomationSecurity=3
 $deck=$app.Presentations.Open($File,-1,0,0)
 $deck.SaveAs($Out,32)
} finally {
 if($deck){$deck.Close()}
 if($app -and $null -ne $prior){$app.AutomationSecurity=$prior}
}
