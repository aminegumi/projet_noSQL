#!/usr/bin/env python
# coding: utf-8

# # Partie 6 - Prediction de la duree d'un trajet
# 
# On lit le fichier `ml_trajets.csv` exporte avec mongoexport (une ligne par trajet nettoye).

# In[1]:


import pandas as pd
import numpy as np
import matplotlib.pyplot as plt
from sklearn.model_selection import train_test_split
from sklearn.linear_model import LinearRegression
from sklearn.metrics import mean_absolute_error, mean_squared_error

df = pd.read_csv("ml_trajets.csv")
print(df.shape)
df.head()


# ## Statistiques descriptives

# In[2]:


print(df[["heure", "distance_km", "age", "duree_min"]].describe().round(2))


# In[3]:


# duree moyenne selon le type de velo et la meteo
print(df.groupby("type_velo")["duree_min"].mean().round(1))
print(df.groupby("meteo")["duree_min"].mean().round(1))
print("correlation distance / duree :", round(df["distance_km"].corr(df["duree_min"]), 2))


# ## Visualisations

# In[4]:


# nuage de points distance / duree (5000 trajets tires au hasard pour que ce soit lisible)
ech = df.sample(5000, random_state=1)
for t, c in [("mecanique", "tab:blue"), ("electrique", "tab:orange")]:
    e = ech[ech["type_velo"] == t]
    plt.scatter(e["distance_km"], e["duree_min"], s=4, alpha=0.4, c=c, label=t)
plt.xlabel("distance (km)")
plt.ylabel("duree (min)")
plt.title("Duree du trajet selon la distance")
plt.legend()
plt.savefig("../captures/6.2_graphe_distance.png", dpi=110, bbox_inches="tight")
plt.close()


# In[5]:


# duree moyenne selon la meteo, pour chaque type de velo
df.groupby(["meteo", "type_velo"])["duree_min"].mean().unstack().plot(kind="bar")
plt.xlabel("meteo")
plt.ylabel("duree moyenne (min)")
plt.title("Duree moyenne selon la meteo et le type de velo")
plt.xticks(rotation=0)
plt.ylim(0, 27)   # place pour la legende
plt.legend(title="type de velo", ncol=2)
plt.savefig("../captures/6.2_graphe_meteo.png", dpi=110, bbox_inches="tight")
plt.close()


# ## Modele : regression lineaire

# In[6]:


# variables texte transformees en colonnes 0/1
X = pd.get_dummies(df.drop(columns="duree_min"),
                   columns=["type_velo", "meteo", "formule", "quartier_depart"], drop_first=True)
y = df["duree_min"]
X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=42)

modele = LinearRegression()
modele.fit(X_train, y_train)
pred = modele.predict(X_test)

print("MAE  :", round(mean_absolute_error(y_test, pred), 2), "min")
print("RMSE :", round(np.sqrt(mean_squared_error(y_test, pred)), 2), "min")
# comparaison : on predit toujours la moyenne
base = np.full(len(y_test), y_train.mean())
print("MAE si on predit toujours la moyenne :", round(mean_absolute_error(y_test, base), 2), "min")


# In[7]:


# erreur moyenne selon la duree reelle du trajet
err = abs(y_test - pred)
print("trajets de moins de 10 min :", round(err[y_test < 10].mean(), 2), "min")
print("trajets de plus de 40 min :", round(err[y_test > 40].mean(), 2), "min")


# In[8]:


# les coefficients les plus forts
coef = pd.Series(modele.coef_, index=X.columns).round(2)
print(coef.sort_values().head(4))
print(coef.sort_values().tail(4))


# ## Interpretation
# 
# Le modele se trompe en moyenne de 2,3 minutes (RMSE 2,98 min), alors qu'en predisant toujours la duree moyenne on se trompe de 7,27 minutes : la regression lineaire explique donc bien la duree. La distance est la variable la plus importante (correlation de 0,91, environ +4,4 min par km). Un velo mecanique ajoute environ 4,8 min par rapport a un electrique, et la pluie (+2,3 min) ou le vent (+1 min) rallongent aussi le trajet. La formule d'abonnement et le quartier de depart n'ont presque pas d'effet. Le modele reste simple : il suppose que tout est lineaire, et il predit mal les trajets tres longs (erreur moyenne d'environ 8 min au-dela de 40 min, contre 1,6 min sous 10 min).
