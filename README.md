# Fractionné

Application web locale de calcul et de suivi de séances. Ouvrir `index.html` dans un navigateur. Pour utiliser l'installation et le mode hors ligne, servir les fichiers sur HTTPS ou sur `localhost`.

Les séances sont enregistrées dans le navigateur, sur l'appareil et l'origine utilisés. Exporter régulièrement une sauvegarde JSON : elles ne sont pas synchronisées entre appareils et peuvent disparaître si les données du navigateur sont effacées. L'import vérifie toute la sauvegarde avant de proposer une fusion ou un remplacement.

Dans **Allures**, renseigner une distance et un chrono, une allure ou une vitesse. Sans distance, un chrono et une allure ou une vitesse permettent de la calculer. Lorsqu'on modifie la distance, la dernière valeur saisie entre chrono, allure et vitesse est conservée. L'affichage de l'allure et du chrono est arrondi au centième de seconde ; les calculs conservent leur précision.

## Tests

Avec Node.js :

```powershell
node --test core.test.js
```
