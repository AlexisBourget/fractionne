# Fractionné

Application web locale de calcul et de suivi de séances. Ouvrir `index.html` dans un navigateur. Pour utiliser l'installation et le mode hors ligne, servir les fichiers sur HTTPS ou sur `localhost`.

Les séances, la VMA et sa distance sont enregistrées dans le navigateur, sur l'appareil et l'origine utilisés. Exporter régulièrement une sauvegarde JSON : elles ne sont pas synchronisées entre appareils et peuvent disparaître si les données du navigateur sont effacées. L'import vérifie toute la sauvegarde avant de proposer une fusion ou un remplacement des séances ; si elle contient une VMA, celle-ci et sa distance remplacent les valeurs locales. Les anciennes sauvegardes de séances restent compatibles et conservent la VMA locale.

Dans **Allures**, choisir 10 km, semi, marathon ou saisir une distance personnalisée, puis renseigner un chrono, une allure ou une vitesse. Les décimales acceptent la virgule ou le point. Sans distance, un chrono et une allure ou une vitesse permettent de la calculer. Lorsqu'on modifie la distance, la dernière valeur saisie entre chrono, allure et vitesse est conservée. L'affichage de l'allure et du chrono est arrondi au centième de seconde ; les calculs conservent leur précision.

Dans les champs numériques, utiliser **Suivant** ou **Entrée** pour passer au champ suivant. Dans le calculateur et les temps réels, la saisie de deux chiffres fait avancer automatiquement. Dans le convertisseur, les minutes du chrono et les secondes saisies avec deux décimales avancent automatiquement ; les autres valeurs restent modifiables.

Dans le calculateur, **Séance composée** permet de saisir des étapes ordonnées avec leur distance, temps cible et nombre de répétitions, puis de répéter l'ensemble du cycle. Par exemple, deux étapes de 1 × 200 m et 1 × 300 m répétées 8 fois produisent 16 efforts alternés ; un cycle unique avec plusieurs étapes permet une pyramide. Une récupération commune est appliquée entre tous les efforts, jamais après le dernier. Le timer suit chaque étape ; l'allure et la vitesse affichées sont les moyennes des efforts, hors récupération. Les séances composées sont enregistrables, réutilisables et incluses dans les sauvegardes. Les temps réels min/max ne sont pas comparés entre distances différentes.

Dans **Historique**, le nombre de séances est regroupé par distance de répétition. Le graphique compare par mois les séances courtes (jusqu’à 400 m) et longues (au-delà de 400 m), sur les 12 derniers mois d’activité.
Une séance composée apparaît une fois pour chaque distance présente et peut être comptée à la fois parmi les séances courtes et longues.

## Publication

Après avoir vérifié et commité les changements, lancer `python publier.py`. Le script pousse la branche suivie sur GitHub, puis déploie en production sur le projet Vercel lié. Il s'arrête en cas d'erreur ou de fichiers non commités. Git et Vercel CLI doivent être installés et authentifiés.

## Tests

Avec Node.js :

```powershell
node --test core.test.js
```
